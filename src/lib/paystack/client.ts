const BASE = "https://api.paystack.co";

/** Carries the HTTP status so callers can tell "Paystack rejected this input" (4xx) from "Paystack is unavailable". */
export class PaystackError extends Error {
  constructor(message: string, public status?: number) { super(message); this.name = "PaystackError"; }
}

function secret() {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new Error("PAYSTACK_SECRET_KEY is not set");
  return key;
}

type Envelope<T> = { status?: boolean; message?: string; data?: T; meta?: { next?: string | null } };

async function callRaw<T>(path: string, init?: RequestInit): Promise<{ data: T; meta?: { next?: string | null } }> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${secret()}`, "Content-Type": "application/json", ...init?.headers },
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => null)) as Envelope<T> | null;
  if (!res.ok || !json?.status) throw new PaystackError(`Paystack error: ${json?.message ?? res.status}`, res.status);
  return { data: json.data as T, meta: json.meta };
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  return (await callRaw<T>(path, init)).data;
}

export type PaystackInit = { authorization_url: string; access_code: string; reference: string };
export type PaystackTransaction = { id: number; status: string; reference: string; amount: number; currency: string; channel?: string; metadata?: unknown };

/**
 * `subaccount` is mandatory in the type on purpose: every ENITIN payment is a Paystack subaccount split, so a caller
 * cannot start a transaction against the main account by forgetting it. Settlement shares and fee bearer follow the
 * subaccount's own configuration in the Paystack dashboard (percentage_charge); see docs/PAYMENT_INTEGRATION.md.
 */
export const initializeTransaction = (body: { email: string; amount: number; currency: string; reference: string; callback_url: string; subaccount: string; metadata: Record<string, unknown> }) =>
  call<PaystackInit>("/transaction/initialize", { method: "POST", body: JSON.stringify(body) });

export const verifyTransaction = (reference: string) =>
  call<PaystackTransaction>(`/transaction/verify/${encodeURIComponent(reference)}`);

export type PaystackBank = { name: string; code: string; slug?: string; active?: boolean; is_deleted?: boolean | null; country?: string; currency?: string; type?: string };

/** Every supported Nigerian bank, following Paystack's cursor pagination (max 100 per page). */
export async function listBanks(): Promise<PaystackBank[]> {
  const out: PaystackBank[] = [];
  let next: string | null | undefined;
  for (let page = 0; page < 10; page++) {
    const qs = new URLSearchParams({ country: "nigeria", use_cursor: "true", perPage: "100" });
    if (next) qs.set("next", next);
    const r = await callRaw<PaystackBank[]>(`/bank?${qs}`);
    out.push(...r.data);
    next = r.meta?.next;
    if (!next) break;
  }
  return out;
}

export type ResolvedAccount = { account_number: string; account_name: string };

/** GET /bank/resolve: asks the bank (via Paystack) who owns an account. Server-side only. */
export const resolveAccountNumber = (accountNumber: string, bankCode: string) =>
  call<ResolvedAccount>(`/bank/resolve?${new URLSearchParams({ account_number: accountNumber, bank_code: bankCode })}`);
