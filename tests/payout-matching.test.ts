import { describe, expect, it } from "vitest";
import { maskAccountNumber, matchNames, normalizeAccountNumber, sameName } from "@/lib/payout/matching";

describe("payout name matching", () => {
  it("treats identical names as exact regardless of case, order, punctuation, titles and accents", () => {
    expect(matchNames("Ada Obi", "ADA OBI")).toBe("exact");
    expect(matchNames("Obi, Ada", "ADA OBI")).toBe("exact");
    expect(matchNames("Mrs. Ada Obi", "OBI ADA")).toBe("exact");
    expect(matchNames("Adá Öbi", "ADA OBI")).toBe("exact");
  });
  it("accepts a name that shares at least two words as partial (banks drop or add middle names)", () => {
    expect(matchNames("Ada Obi", "ADA CHIOMA OBI")).toBe("partial");
    expect(matchNames("Enitin Foods Ltd", "ENITIN FOODS LIMITED")).toBe("exact");
  });
  it("accepts a single matching word only when one name is a single word", () => {
    expect(matchNames("Enitin", "ENITIN FOODS LIMITED")).toBe("partial");
    expect(matchNames("Ada Obi", "ADA JOHNSON")).toBe("mismatch");
  });
  it("rejects different or empty names", () => {
    expect(matchNames("Ada Obi", "JOHN SMITH")).toBe("mismatch");
    expect(matchNames("", "ADA OBI")).toBe("mismatch");
    expect(matchNames("Mr", "ADA OBI")).toBe("mismatch");
  });
  it("compares confirmed names on words, not formatting", () => {
    expect(sameName("ada  obi", "ADA OBI")).toBe(true);
    expect(sameName("ADA OBI", "ADA CHIOMA OBI")).toBe(false);
  });
});

describe("account numbers", () => {
  it("accepts exactly 10 digits (spaces and dashes ignored) and rejects everything else", () => {
    expect(normalizeAccountNumber("0123456789")).toBe("0123456789");
    expect(normalizeAccountNumber("0123 456 789")).toBe("0123456789");
    expect(normalizeAccountNumber("0123-456-789")).toBe("0123456789");
    for (const bad of ["", "123456789", "01234567890", "01234abcde", "0123456789 ; DROP"]) expect(normalizeAccountNumber(bad)).toBeNull();
  });
  it("masks all but the last four digits", () => {
    expect(maskAccountNumber("0123456789")).toBe("******6789");
  });
});
