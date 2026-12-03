import { ok } from "@/lib/api";
import { adminRoute } from "@/lib/admin-route";
import { getBanks, requireOwner } from "@/services/payout.service";

export const runtime = "nodejs";

/** Paystack's supported bank list (name and code only), so nobody has to know a bank code. */
export const GET = adminRoute(async ({ admin }) => {
  requireOwner(admin);
  return ok({ banks: await getBanks() });
});
