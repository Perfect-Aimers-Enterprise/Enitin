import { AppError } from "@/lib/api";

/** Paystack subaccount codes look like ACCT_ followed by lowercase letters and digits. */
const SUBACCOUNT_PATTERN = /^ACCT_[A-Za-z0-9]{6,40}$/;

export type SubaccountConfig = { ok: true; code: string } | { ok: false; reason: "missing" | "invalid" };

/** Pure check of the configured subaccount code (takes the environment as an argument so it is easy to test). */
export function readSubaccountCode(env: Record<string, string | undefined> = process.env): SubaccountConfig {
  const code = env.PAYSTACK_SUBACCOUNT_CODE?.trim();
  if (!code) return { ok: false, reason: "missing" };
  if (!SUBACCOUNT_PATTERN.test(code)) return { ok: false, reason: "invalid" };
  return { ok: true, code };
}

export const PAYMENTS_UNAVAILABLE_MESSAGE = "Payments are temporarily unavailable. Please try again later.";

/**
 * Server-side gate that runs BEFORE an order is created or Paystack is called. There is deliberately no fallback to the
 * main Paystack account: without a valid subaccount code, checkout stops here. Only the problem is logged, never a value.
 */
export function requireSubaccountCode(): string {
  const cfg = readSubaccountCode();
  if (!cfg.ok) {
    console.error(`[payments] Checkout blocked: PAYSTACK_SUBACCOUNT_CODE is ${cfg.reason}. Set a valid Paystack subaccount code (ACCT_...) in the server environment.`);
    throw new AppError("PAYMENTS_UNAVAILABLE", PAYMENTS_UNAVAILABLE_MESSAGE, 503);
  }
  return cfg.code;
}
