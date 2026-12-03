"use client";
import { useEffect, useMemo, useState } from "react";
import { Badge, btnGhost, btnPrimary, Card, Field, inputCls } from "@/components/admin/ui";
import { api, ApiError } from "@/lib/admin-fetch";

type Bank = { name: string; code: string };
type Account = { bankName: string; bankCode: string; accountNumberMasked: string; accountName: string; resolvedAccountName: string; matchLevel: string; verificationStatus: string; verifiedAt: string; updatedAt: string };
type Readiness = { subaccountCode: boolean; ownerEmail: boolean; smtp: boolean };
type Verified = { bankName: string; bankCode: string; resolvedAccountName: string; match: "exact" | "partial" | "mismatch" };
type SaveResult = { account: Account | null; readiness: Readiness; notification: { sent: boolean; reason?: string }; isNew: boolean };

const fmt = (iso: string) => new Date(iso).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });

export function PayoutForm({ initial }: { initial: { account: Account | null; readiness: Readiness } }) {
  const [account, setAccount] = useState(initial.account);
  const [readiness, setReadiness] = useState(initial.readiness);
  const [banks, setBanks] = useState<Bank[] | null>(null);
  const [banksError, setBanksError] = useState("");
  const [filter, setFilter] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountName, setAccountName] = useState("");
  const [verified, setVerified] = useState<Verified | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<"verify" | "save" | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<SaveResult | null>(null);

  useEffect(() => {
    api<{ banks: Bank[] }>("/api/admin/settings/payout/banks").then((r) => setBanks(r.banks)).catch((e) => setBanksError(e instanceof ApiError ? e.message : "The bank list could not be loaded."));
  }, []);

  const shown = useMemo(() => (banks ?? []).filter((b) => b.name.toLowerCase().includes(filter.trim().toLowerCase()) || b.code === bankCode), [banks, filter, bankCode]);
  const edit = (fn: () => void) => { fn(); setVerified(null); setConfirm(false); setSaved(null); setError(""); setErrors({}); };
  const payload = { bankCode, accountNumber, accountName };
  const ready = bankCode && accountNumber.replace(/\D/g, "").length === 10 && accountName.trim().length >= 2;

  function fail(x: unknown) {
    if (x instanceof ApiError) { setError(x.message); setErrors(x.fields); } else setError("Something went wrong. Try again.");
  }

  async function verify() {
    setBusy("verify"); setError(""); setErrors({}); setVerified(null); setConfirm(false); setSaved(null);
    try { setVerified(await api<Verified>("/api/admin/settings/payout/verify", { body: payload })); }
    catch (x) { fail(x); } finally { setBusy(null); }
  }

  async function save() {
    if (!verified) return;
    setBusy("save"); setError("");
    try {
      const r = await api<SaveResult>("/api/admin/settings/payout", { method: "PUT", body: { ...payload, confirm: true, confirmedAccountName: verified.resolvedAccountName } });
      setSaved(r); setAccount(r.account); setReadiness(r.readiness);
      setVerified(null); setConfirm(false); setAccountNumber(""); setAccountName(""); setBankCode(""); setFilter("");
    } catch (x) { fail(x); } finally { setBusy(null); }
  }

  const canSave = verified && verified.match !== "mismatch" && confirm;
  return (
    <div className="max-w-3xl space-y-5">
      <Card title="Current payout account" action={account ? <Badge tone="green">Verified</Badge> : <Badge tone="gray">Not set</Badge>}>
        {account ? (
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div><dt className="text-text-2">Bank</dt><dd className="font-medium">{account.bankName} <span className="text-text-2">({account.bankCode})</span></dd></div>
            <div><dt className="text-text-2">Account number</dt><dd className="font-medium tabular-nums">{account.accountNumberMasked}</dd></div>
            <div><dt className="text-text-2">Account holder (bank record)</dt><dd className="font-medium">{account.resolvedAccountName}</dd></div>
            <div><dt className="text-text-2">Verified</dt><dd className="font-medium">{fmt(account.verifiedAt)}</dd></div>
          </dl>
        ) : <p className="text-sm text-text-2">No payout account has been saved yet.</p>}
        <ul className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
          <li className="flex justify-between gap-3"><span>Paystack subaccount code (server setting)</span>{readiness.subaccountCode ? <Badge tone="green">Configured</Badge> : <Badge tone="red">Missing: payments are blocked</Badge>}</li>
          <li className="flex justify-between gap-3"><span>Owner notification email (server setting)</span>{readiness.ownerEmail && readiness.smtp ? <Badge tone="green">Configured</Badge> : <Badge tone="red">{readiness.ownerEmail ? "SMTP not configured" : "Not configured"}</Badge>}</li>
        </ul>
        <p className="mt-3 text-xs text-text-2">The full account number is never shown again after saving. It is sent once to the project owner so a Paystack subaccount can be created.</p>
      </Card>

      <Card title={account ? "Update payout account" : "Add payout account"}>
        {saved && (
          <div role="status" className="mb-5 space-y-1 rounded-md border border-gold bg-bg-2 p-4 text-sm">
            <p className="font-semibold">{saved.isNew ? "Payout account saved and verified." : "Payout account updated and verified."}</p>
            {saved.notification.sent
              ? <p>The project owner has been emailed the new details.</p>
              : <p className="text-red-700 dark:text-red-400">The details were saved, but the owner notification email could not be sent{saved.notification.reason === "NOT_CONFIGURED" ? " because the owner email address is not configured on the server" : ""}. Fix the email settings and save again to resend it, or tell the project owner directly.</p>}
          </div>
        )}
        {banksError && <p role="alert" className="mb-4 text-sm text-red-700 dark:text-red-400">{banksError} Verification is unavailable until the bank list loads.</p>}
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ready && !busy) verify(); }}>
          <Field label="Bank" htmlFor="payout-bank-filter" error={errors.bankCode} hint="Type to search, then choose your bank. The bank code is filled in for you.">
            <input id="payout-bank-filter" className={inputCls} placeholder={banks ? "Search banks…" : "Loading banks…"} value={filter} disabled={!banks} onChange={(e) => setFilter(e.target.value)} autoComplete="off" />
            <select aria-label="Bank" size={5} className={`${inputCls} mt-2 h-auto py-1`} disabled={!banks} value={bankCode} onChange={(e) => edit(() => setBankCode(e.target.value))} aria-invalid={Boolean(errors.bankCode)}>
              {shown.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
            </select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Bank code" htmlFor="payout-code" hint="Filled automatically from the bank you choose."><input id="payout-code" className={inputCls} readOnly value={bankCode} placeholder="Choose a bank" /></Field>
            <Field label="Account number" htmlFor="payout-number" error={errors.accountNumber}>
              <input id="payout-number" className={inputCls} inputMode="numeric" autoComplete="off" maxLength={13} placeholder="10 digits" value={accountNumber} onChange={(e) => edit(() => setAccountNumber(e.target.value.replace(/[^\d\s-]/g, "")))} aria-invalid={Boolean(errors.accountNumber)} />
            </Field>
          </div>
          <Field label="Account holder name" htmlFor="payout-name" error={errors.accountName} hint="As it appears on the bank account. It is checked against the bank's record.">
            <input id="payout-name" className={inputCls} autoComplete="off" value={accountName} onChange={(e) => edit(() => setAccountName(e.target.value))} aria-invalid={Boolean(errors.accountName)} />
          </Field>
          <Field label="Verification status">
            <p className="flex h-11 items-center">{verified && verified.match !== "mismatch" ? <Badge tone="green">Verified with Paystack: confirm below to save</Badge> : <Badge tone="gray">Not verified</Badge>}</p>
          </Field>

          {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}

          <button className={btnGhost} disabled={!ready || busy !== null}>{busy === "verify" ? "Verifying with Paystack…" : "Verify account"}</button>
        </form>

        {verified && verified.match !== "mismatch" && (
          <div className="mt-5 space-y-3 rounded-md border border-border bg-bg-2 p-4 text-sm">
            <p>Paystack returned this account holder name for <strong>{verified.bankName}</strong>:</p>
            <p className="font-heading text-2xl font-semibold">{verified.resolvedAccountName}</p>
            {verified.match === "partial" && <p className="text-text-2">Your typed name matches this record only partly (banks often shorten or reorder names). Check that this is the right account.</p>}
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /><span>I confirm these account details are correct and belong to ENITIN&apos;s payout account.</span></label>
            <button type="button" className={btnPrimary} disabled={!canSave || busy !== null} onClick={save}>{busy === "save" ? "Saving…" : account ? "Save changes" : "Save payout account"}</button>
          </div>
        )}
      </Card>
    </div>
  );
}
