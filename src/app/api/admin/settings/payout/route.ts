import { ok } from "@/lib/api";
import { adminRoute } from "@/lib/admin-route";
import { readJson } from "@/lib/security/request";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { getPayoutView, requireOwner, savePayoutAccount } from "@/services/payout.service";

export const runtime = "nodejs";

/** Current payout account (account number masked) and what is still missing in the environment. Owner only. */
export const GET = adminRoute(async ({ admin }) => {
  requireOwner(admin);
  return ok(await getPayoutView());
});

/** Verified save. Re-verifies with Paystack on the server, then emails the project owner. Owner only. */
export const PUT = adminRoute(async ({ req, admin }) => {
  requireOwner(admin);
  await enforceRateLimit(`payout-save:${admin.id}`, 10, 15 * 60 * 1000);
  return ok(await savePayoutAccount(await readJson(req), admin));
});
