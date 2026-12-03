# Payment integration (Paystack)

1. `POST /api/public/orders` first checks `PAYSTACK_SUBACCOUNT_CODE` (see "Subaccount routing" below), then prices the cart on the server, stores the order (PENDING_PAYMENT) and calls Paystack *initialize* with the amount in kobo, a generated reference (`DKP-` + 24 hex), the callback `{APP_URL}/checkout/complete` and the `subaccount` code.
2. The customer pays on Paystack. The browser returns to `/checkout/complete` which calls `GET /api/public/payments/verify?reference=`; the webhook may arrive first or second.
3. `verifyAndApplyPayment(reference)` asks Paystack and requires: status `success`, same reference, same currency, amount equal to the stored order total in kobo. Anything else leaves the order unpaid (`mismatch`, `pending`, `failed`).
4. The payment row is *claimed* with a conditional update, so exactly one caller marks the order PAID, creates the tracking token (hash stored), writes history and sends emails. Concurrent verify/webhook calls are safe (tested).
5. If Paystack cannot be reached when starting a payment, the order is cancelled and `PAYMENT_INIT_FAILED` is returned.

## Subaccount routing (ENITIN)
Every transaction is initialised with Paystack's `subaccount` parameter, taken from `PAYSTACK_SUBACCOUNT_CODE`.
- The check runs on the server **before any order is created**. Missing, empty or malformed (`ACCT_` + letters/digits) = HTTP 503, code `PAYMENTS_UNAVAILABLE`, customer message "Payments are temporarily unavailable. Please try again later." and a log line naming the problem (never a value). There is no fallback to the main Paystack account.
- A well-formed code that Paystack rejects (unknown or disabled subaccount) is treated the same way: the just-created order is cancelled and the customer gets the same message.
- `initializeTransaction` requires `subaccount` in its TypeScript type, so no code path can start a payment without it.
- Amounts are never altered. Verification (reference, amount, currency, status), webhook signature, idempotency and fulfilment are unchanged.

### What Paystack actually does (settlement)
Using a subaccount is a *split*, not a bypass. The customer still pays Paystack, and Paystack still processes and settles the payment. Per Paystack's documentation:
- By default the subaccount's `percentage_charge` is the share kept by the **main** account; the rest goes to the subaccount. (`percentage_charge: 0` means the subaccount receives everything, before fees.)
- By default the **main account bears Paystack's transaction fee**. Setting `bearer: "subaccount"` shifts it to the subaccount. This app does not set `bearer` or `transaction_charge`; the subaccount's own configuration decides, so the split rules live in the Paystack dashboard, not in code.
- The subaccount is settled to the bank account it was created with, on Paystack's settlement schedule for that subaccount (not instantly). The main account's balance and settlement are separate.
- Paystack is not liable for payouts to a wrong account, which is why the payout account is verified with Paystack before it can be saved.
Verify current behaviour in the Paystack docs (https://paystack.com/docs/payments/split-payments) before going live.

### Creating the subaccount (project owner)
1. The ENITIN administrator (OWNER account) saves and verifies the bank account in **Admin > Settings > Payout account**. The project owner then receives the "ENITIN Payout Account Updated" email with bank name, bank code and account number.
2. In the Paystack dashboard open **Subaccounts** (or `POST /subaccount`) and create one with: business name, the bank and account number from the email, and `percentage_charge` (the share the main account keeps; 0 if the subaccount should receive everything). Confirm the account name Paystack shows.
3. Copy the subaccount code (`ACCT_...`) and set it as `PAYSTACK_SUBACCOUNT_CODE` in the production environment, then redeploy/restart.
4. Make a test-mode payment and confirm the order turns PAID and the transaction shows the subaccount in the Paystack dashboard.
If the payout account changes, create/update the subaccount and update `PAYSTACK_SUBACCOUNT_CODE`; saving new details here does not change an existing subaccount by itself.

Secret keys live only in environment variables. The browser redirect is never trusted. Default currency NGN (setting `business.currency`).

**Refunds**: Paystack's refund API is not integrated. Refund in the Paystack dashboard, then use *Record a refund* on the order so revenue and reports stay correct (partial or full; capped at the amount paid).
