import { createHmac } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("Set TEST_DATABASE_URL to an empty PostgreSQL test database that already has the schema.");
if (!/test/i.test(url)) throw new Error("Refusing to run: TEST_DATABASE_URL must contain 'test' so real data is never truncated.");

async function makeClient() {
  // In sandboxes without Prisma's native engine, TEST_USE_PG_ADAPTER=1 runs the same client through the pg driver adapter.
  if (process.env.TEST_USE_PG_ADAPTER) {
    const { PrismaPg } = await import("@prisma/adapter-pg");
    return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) } as never);
  }
  return new PrismaClient({ datasourceUrl: url });
}
export const testDb = await makeClient();

export async function resetDb() {
  await testDb.$executeRawUnsafe(`TRUNCATE "Admin","AdminAuditLog","DeliveryZone","EmailLog","Faq","Meal","MealCategory","Order","OrderItem","OrderStatusHistory","PasswordResetToken","Payment","RateLimit","ReportLog","Session","SiteSetting","SpecialMealOption","WebhookEvent" RESTART IDENTITY CASCADE`);
}

export const sign = (body: string, secret = "sk_test_integration") => createHmac("sha512", secret).update(body).digest("hex");

/** Paystack stand-in: initialization echoes the reference; verification returns whatever the test sets. */
export function installPaystack(vi: { stubGlobal: (k: string, v: unknown) => void; fn: (impl: (...a: any[]) => any) => any }) {
  const state: { verify: { status: string; amountOverride?: number; currencyOverride?: string; channel?: string }; initFails: boolean; verifyCalls: number; initBodies: Record<string, unknown>[]; initError: string | null; resolve: { status: number; name: string } } = { verify: { status: "success", channel: "card" }, initFails: false, verifyCalls: 0, initBodies: [], initError: null, resolve: { status: 200, name: "ADA OBI" } };
  const initialised = new Map<string, { amount: number; currency: string }>();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: { body?: string }) => {
    const res = (data: unknown, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => ({ status: ok, message: ok ? "ok" : "bad", data }) });
    if (url.includes("/bank/resolve")) {
      if (state.resolve.status !== 200) return { ok: false, status: state.resolve.status, json: async () => ({ status: false, message: "Could not resolve account name" }) };
      return res({ account_number: new URL(url).searchParams.get("account_number"), account_name: state.resolve.name });
    }
    if (/\/bank\?/.test(url)) {
      return res([
        { name: "Zenith Bank", code: "057", active: true, is_deleted: false, country: "Nigeria", currency: "NGN" },
        { name: "Access Bank", code: "044", active: true, is_deleted: false, country: "Nigeria", currency: "NGN" },
        { name: "Closed Bank", code: "999", active: false, is_deleted: false, country: "Nigeria", currency: "NGN" },
      ]);
    }
    if (url.endsWith("/transaction/initialize")) {
      if (state.initFails) return res(null, false);
      if (state.initError) return { ok: false, status: 400, json: async () => ({ status: false, message: state.initError }) };
      const b = JSON.parse(init!.body!);
      state.initBodies.push(b);
      initialised.set(b.reference, { amount: b.amount, currency: b.currency });
      return res({ authorization_url: `https://checkout.paystack.test/${b.reference}`, access_code: "ac_1", reference: b.reference });
    }
    const m = url.match(/\/transaction\/verify\/(.+)$/);
    if (m) {
      state.verifyCalls++;
      const ref = decodeURIComponent(m[1]); const i = initialised.get(ref) ?? { amount: 0, currency: "NGN" };
      return res({ id: 4242, status: state.verify.status, reference: ref, amount: state.verify.amountOverride ?? i.amount, currency: state.verify.currencyOverride ?? i.currency, channel: state.verify.channel });
    }
    return res(null, false);
  }));
  return state;
}
