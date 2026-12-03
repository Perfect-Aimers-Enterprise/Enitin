import { afterEach, describe, expect, it, vi } from "vitest";
import { readSubaccountCode, requireSubaccountCode } from "@/lib/paystack/subaccount";

describe("PAYSTACK_SUBACCOUNT_CODE validation", () => {
  it("accepts a well-formed code and trims whitespace", () => {
    expect(readSubaccountCode({ PAYSTACK_SUBACCOUNT_CODE: "ACCT_abc123def456" })).toEqual({ ok: true, code: "ACCT_abc123def456" });
    expect(readSubaccountCode({ PAYSTACK_SUBACCOUNT_CODE: "  ACCT_abc123def456\n" })).toEqual({ ok: true, code: "ACCT_abc123def456" });
  });
  it("reports missing and empty values as missing", () => {
    expect(readSubaccountCode({})).toEqual({ ok: false, reason: "missing" });
    expect(readSubaccountCode({ PAYSTACK_SUBACCOUNT_CODE: "" })).toEqual({ ok: false, reason: "missing" });
    expect(readSubaccountCode({ PAYSTACK_SUBACCOUNT_CODE: "   " })).toEqual({ ok: false, reason: "missing" });
  });
  it("reports malformed values as invalid", () => {
    for (const bad of ["ACCT_", "ACCT_ab", "acct_abc123def456", "SPL_abc123def456", "ACCT_abc 123def", "ACCT_abc123def456; x", "pk_test_123"]) {
      expect(readSubaccountCode({ PAYSTACK_SUBACCOUNT_CODE: bad })).toEqual({ ok: false, reason: "invalid" });
    }
  });
});

describe("requireSubaccountCode", () => {
  const original = process.env.PAYSTACK_SUBACCOUNT_CODE;
  afterEach(() => { vi.restoreAllMocks(); if (original === undefined) delete process.env.PAYSTACK_SUBACCOUNT_CODE; else process.env.PAYSTACK_SUBACCOUNT_CODE = original; });

  it("throws a customer-safe 503 and logs the problem without leaking the value or any secret", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.PAYSTACK_SUBACCOUNT_CODE = "bad-value-123";
    process.env.PAYSTACK_SECRET_KEY = "sk_test_SECRET";
    let err: any;
    try { requireSubaccountCode(); } catch (e) { err = e; }
    expect(err).toMatchObject({ code: "PAYMENTS_UNAVAILABLE", status: 503, message: "Payments are temporarily unavailable. Please try again later." });
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).toContain("PAYSTACK_SUBACCOUNT_CODE");
    expect(logged).not.toContain("bad-value-123");
    expect(logged).not.toContain("sk_test_SECRET");
  });
  it("returns the code when valid", () => {
    process.env.PAYSTACK_SUBACCOUNT_CODE = "ACCT_validcode99";
    expect(requireSubaccountCode()).toBe("ACCT_validcode99");
  });
});
