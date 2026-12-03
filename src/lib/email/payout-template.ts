import { esc, layout } from "./templates";

export type PayoutEmailData = {
  isNew: boolean;
  adminName: string;
  accountHolderName: string;
  bankName: string;
  bankCode: string;
  accountNumber: string;
  verificationStatus: string;
  updatedAtLabel: string;
};

const TITLE = "ENITIN Payout Account Updated";
const row = (k: string, v: string) => `<tr><td style="padding:8px 0;color:#777777;width:42%">${esc(k)}</td><td style="padding:8px 0;font-weight:600">${esc(v)}</td></tr>`;

/** The owner needs the full account number to create the Paystack subaccount, so it is included here and nowhere else (never stored in the email log). */
export function payoutUpdatedEmail(d: PayoutEmailData) {
  const change = d.isNew ? "New payout account" : "Updated payout account";
  const rows: [string, string][] = [
    ["Change", change],
    ["Updated by (administrator)", d.adminName],
    ["Account holder name", d.accountHolderName],
    ["Bank name", d.bankName],
    ["Bank code", d.bankCode],
    ["Account number", d.accountNumber],
    ["Verification status", d.verificationStatus],
    ["Date and time", d.updatedAtLabel],
  ];
  const next = "Next step: create (or update) the matching subaccount in the Paystack dashboard, then set its code as PAYSTACK_SUBACCOUNT_CODE in the ENITIN production environment. Checkout stays blocked until that code is set.";
  return {
    subject: TITLE,
    html: layout(TITLE, `<table width="100%" cellspacing="0" style="font-size:14px;border-top:1px solid #E8D9A5">${rows.map(([k, v]) => row(k, v)).join("")}</table><p style="margin-top:20px;font-size:13px;line-height:1.6;color:#222222">${esc(next)}</p><p style="font-size:12px;color:#777777;line-height:1.6">This email contains bank details. Do not forward it.</p>`),
    text: `${TITLE}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${next}\n\nThis email contains bank details. Do not forward it.`,
  };
}
