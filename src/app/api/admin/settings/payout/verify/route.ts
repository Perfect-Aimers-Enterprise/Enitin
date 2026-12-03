import { ok } from "@/lib/api";
import { adminRoute } from "@/lib/admin-route";
import { readJson } from "@/lib/security/request";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireOwner, verifyPayoutAccount } from "@/services/payout.service";

export const runtime = "nodejs";

/** Resolves the account with Paystack and compares names. Read-only: nothing is saved here. Owner only. */
export const POST = adminRoute(async ({ req, admin }) => {
  requireOwner(admin);
  await enforceRateLimit(`payout-verify:${admin.id}`, 20, 15 * 60 * 1000);
  return ok(await verifyPayoutAccount(await readJson(req)));
});
