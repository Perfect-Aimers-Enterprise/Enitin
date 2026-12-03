import { Card, PageHeader } from "@/components/admin/ui";
import { PayoutForm } from "@/components/forms/payout-form";
import { requireAdminPage } from "@/lib/auth/session";
import { getPayoutView } from "@/services/payout.service";

export const metadata = { title: "Payout account" };

export default async function Page() {
  const admin = await requireAdminPage("/admin/settings/payout");
  return (
    <>
      <PageHeader title="Payout account" subtitle="The bank account that ENITIN's Paystack payments are settled into. Details are verified with Paystack before they can be saved." />
      {admin.role === "OWNER"
        ? <PayoutForm initial={await getPayoutView()} />
        : <div className="max-w-3xl"><Card title="Owner access only"><p className="text-sm">Payout account details can only be managed by the owner account.</p></Card></div>}
    </>
  );
}
