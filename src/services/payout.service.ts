import { z } from "zod";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api";
import { listBanks, PaystackError, resolveAccountNumber, type PaystackBank } from "@/lib/paystack/client";
import { readSubaccountCode } from "@/lib/paystack/subaccount";
import { maskAccountNumber, matchNames, normalizeAccountNumber, sameName, type NameMatch } from "@/lib/payout/matching";
import { payoutUpdatedEmail } from "@/lib/email/payout-template";
import { emailConfigured } from "@/lib/email/transport";
import type { CurrentAdmin } from "@/lib/auth/session";
import { getSetting } from "./settings.service";
import { sendEmail } from "./email.service";

/**
 * The payout account lives in one SiteSetting row. It is deliberately NOT part of settingDefs, so the generic
 * PUT /api/admin/settings endpoint can never write it: the only way to save it is the verified flow below.
 */
const KEY = "payout.account";

const stored = z.object({
  bankName: z.string(), bankCode: z.string(), accountNumber: z.string(),
  accountName: z.string(), resolvedAccountName: z.string(),
  matchLevel: z.enum(["exact", "partial"]), verificationStatus: z.literal("VERIFIED"),
  verifiedAt: z.string(), updatedAt: z.string(),
});
type Stored = z.infer<typeof stored>;

export const payoutInputSchema = z.object({
  bankCode: z.string().trim().regex(/^\d{2,8}$/, "Choose your bank from the list"),
  accountNumber: z.string().trim().transform((v, ctx) => {
    const n = normalizeAccountNumber(v);
    if (!n) { ctx.addIssue({ code: "custom", message: "Enter the 10-digit account number" }); return z.NEVER; }
    return n;
  }),
  accountName: z.string().trim().min(2, "Enter the account holder name").max(120),
}).strict();

export const payoutSaveSchema = payoutInputSchema.extend({
  confirm: z.literal(true, { error: "Confirm the verified account details before saving" }),
  confirmedAccountName: z.string().trim().min(1).max(200),
}).strict();

export function requireOwner(admin: CurrentAdmin) {
  if (admin.role !== "OWNER") throw new AppError("FORBIDDEN", "Only the owner account can manage payout details.", 403);
}

// ---- bank list (cached; Paystack's list changes rarely) ----
const BANK_TTL_MS = 6 * 60 * 60 * 1000;
let bankCache: { at: number; banks: { name: string; code: string }[] } | null = null;

export async function getBanks(): Promise<{ name: string; code: string }[]> {
  if (bankCache && Date.now() - bankCache.at < BANK_TTL_MS) return bankCache.banks;
  let raw: PaystackBank[];
  try { raw = await listBanks(); }
  catch (e) {
    console.error("[payout] could not load the Paystack bank list", e instanceof Error ? e.message : "unknown error");
    throw new AppError("BANKS_UNAVAILABLE", "The bank list could not be loaded from Paystack. Try again shortly.", 502);
  }
  const seen = new Set<string>();
  const banks = raw
    .filter((b) => b.code && b.name && b.active !== false && !b.is_deleted && (!b.currency || b.currency === "NGN"))
    .filter((b) => (seen.has(b.code) ? false : (seen.add(b.code), true)))
    .map((b) => ({ name: b.name, code: b.code }))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!banks.length) throw new AppError("BANKS_UNAVAILABLE", "Paystack returned no banks. Try again shortly.", 502);
  bankCache = { at: Date.now(), banks };
  return banks;
}

// ---- verification ----
export type Verification = { bankName: string; bankCode: string; accountNumber: string; resolvedAccountName: string; match: NameMatch };

async function verifyWithPaystack(input: z.infer<typeof payoutInputSchema>): Promise<Verification> {
  // The bank name always comes from Paystack's list for the chosen code, never from the browser.
  const bank = (await getBanks()).find((b) => b.code === input.bankCode);
  if (!bank) throw new AppError("INVALID_BANK", "That bank is not supported. Choose one from the list.", 422, { bankCode: "Choose your bank from the list" });

  let resolved;
  try { resolved = await resolveAccountNumber(input.accountNumber, input.bankCode); }
  catch (e) {
    if (e instanceof PaystackError && e.status && [400, 404, 422].includes(e.status)) {
      throw new AppError("ACCOUNT_NOT_FOUND", "No account was found with that number at the selected bank. Check both and try again.", 422, { accountNumber: "Account not found at this bank" });
    }
    // Missing key, timeout, rate limit, 5xx: verification did not happen, so nothing may be approved.
    console.error("[payout] account verification unavailable", e instanceof PaystackError ? `status ${e.status ?? "n/a"}` : "network or configuration error");
    throw new AppError("VERIFICATION_UNAVAILABLE", "Account verification could not be completed right now, so nothing was saved. Try again shortly.", 502);
  }
  if (!resolved?.account_name) throw new AppError("VERIFICATION_UNAVAILABLE", "Paystack did not return an account name, so the account could not be verified. Nothing was saved.", 502);
  return { bankName: bank.name, bankCode: bank.code, accountNumber: input.accountNumber, resolvedAccountName: resolved.account_name, match: matchNames(input.accountName, resolved.account_name) };
}

/** Step 1 (read-only): ask the bank who owns the account and compare with what was typed. Nothing is saved. */
export async function verifyPayoutAccount(raw: unknown) {
  const v = await verifyWithPaystack(payoutInputSchema.parse(raw));
  return { bankName: v.bankName, bankCode: v.bankCode, resolvedAccountName: v.resolvedAccountName, match: v.match };
}

// ---- reading ----
async function readStored(): Promise<Stored | null> {
  const row = await db.siteSetting.findUnique({ where: { key: KEY } });
  const parsed = row ? stored.safeParse(row.value) : null;
  return parsed?.success ? parsed.data : null;
}

/** What the browser may see: the account number is masked, and the full number is never returned after saving. */
export async function getPayoutView() {
  const s = await readStored();
  return {
    account: s && { bankName: s.bankName, bankCode: s.bankCode, accountNumberMasked: maskAccountNumber(s.accountNumber), accountName: s.accountName, resolvedAccountName: s.resolvedAccountName, matchLevel: s.matchLevel, verificationStatus: s.verificationStatus, verifiedAt: s.verifiedAt, updatedAt: s.updatedAt },
    readiness: {
      subaccountCode: readSubaccountCode().ok,
      ownerEmail: ownerEmailTargets().length > 0,
      smtp: emailConfigured(),
    },
  };
}

// ---- saving ----
function ownerEmailTargets() {
  return (process.env.ENITIN_OWNER_NOTIFICATION_EMAIL ?? "").split(",").map((s) => s.trim()).filter((s) => z.string().email().safeParse(s).success);
}

export type NotificationOutcome = { sent: boolean; reason?: "NOT_CONFIGURED" | "SEND_FAILED" };

async function notifyOwner(data: Omit<Parameters<typeof payoutUpdatedEmail>[0], "updatedAtLabel">, at: Date): Promise<NotificationOutcome> {
  const to = ownerEmailTargets();
  if (!to.length) {
    console.error("[payout] Owner notification not sent: ENITIN_OWNER_NOTIFICATION_EMAIL is missing or invalid.");
    return { sent: false, reason: "NOT_CONFIGURED" };
  }
  try {
    const tz = await getSetting("reports.timezone").catch(() => "Africa/Lagos");
    const label = `${new Intl.DateTimeFormat("en-NG", { dateStyle: "full", timeStyle: "long", timeZone: tz }).format(at)} (${at.toISOString()})`;
    const mail = payoutUpdatedEmail({ ...data, updatedAtLabel: label });
    // storeBody:false keeps the account number out of the email log table and out of the automatic retry queue.
    const r = await sendEmail({ to, template: "payout-account-updated", ...mail, storeBody: false });
    if (!r.ok) { console.error("[payout] Owner notification email failed to send.", { logId: r.logId }); return { sent: false, reason: "SEND_FAILED" }; }
    return { sent: true };
  } catch {
    console.error("[payout] Owner notification email failed unexpectedly.");
    return { sent: false, reason: "SEND_FAILED" };
  }
}

/**
 * Step 2: re-verifies with Paystack (the browser's earlier result is never trusted), requires the administrator's
 * confirmation of the bank-returned name, saves, then emails the project owner. A failed email never undoes the save.
 */
export async function savePayoutAccount(raw: unknown, admin: CurrentAdmin) {
  const input = payoutSaveSchema.parse(raw);
  const v = await verifyWithPaystack(input);
  if (v.match === "mismatch") {
    throw new AppError("NAME_MISMATCH", `The account holder name does not match the bank's record (${v.resolvedAccountName}). Correct the name or the account details and verify again.`, 422, { accountName: "Does not match the name on the bank account" });
  }
  if (!sameName(input.confirmedAccountName, v.resolvedAccountName)) {
    throw new AppError("CONFIRMATION_STALE", "The verified account name has changed since you confirmed it. Verify again and confirm.", 409);
  }

  const previous = await readStored();
  const now = new Date();
  const value: Stored = {
    bankName: v.bankName, bankCode: v.bankCode, accountNumber: v.accountNumber,
    accountName: input.accountName, resolvedAccountName: v.resolvedAccountName,
    matchLevel: v.match, verificationStatus: "VERIFIED", verifiedAt: now.toISOString(), updatedAt: now.toISOString(),
  };
  await db.$transaction([
    db.siteSetting.upsert({ where: { key: KEY }, create: { key: KEY, value: value as never, updatedById: admin.id }, update: { value: value as never, updatedById: admin.id } }),
    // The audit trail records what changed but never the full account number.
    db.adminAuditLog.create({ data: { adminId: admin.id, action: previous ? "payout.update" : "payout.create", entity: "SiteSetting", entityId: KEY, metadata: { bankCode: v.bankCode, accountLast4: v.accountNumber.slice(-4), matchLevel: v.match } } }),
  ]);

  const notification = await notifyOwner({
    isNew: !previous, adminName: admin.name, accountHolderName: v.resolvedAccountName,
    bankName: v.bankName, bankCode: v.bankCode, accountNumber: v.accountNumber, verificationStatus: `Verified with Paystack (${v.match} name match)`,
  }, now);
  return { ...(await getPayoutView()), notification, isNew: !previous };
}
