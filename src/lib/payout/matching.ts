/** Pure helpers for payout account verification. No I/O, so they are unit-tested directly. */

export type NameMatch = "exact" | "partial" | "mismatch";

// Honorifics and company suffixes that banks add or drop inconsistently.
const IGNORED = new Set(["MR", "MRS", "MS", "MISS", "DR", "PROF", "CHIEF", "ALHAJI", "ALHAJA", "ENGR", "BARR", "HON", "SIR", "LTD", "LIMITED", "PLC", "LLC", "INC", "NIG", "NIGERIA"]);

export function nameTokens(name: string): string[] {
  const cleaned = name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  if (!cleaned) return [];
  return [...new Set(cleaned.split(" ").filter((t) => t && !IGNORED.has(t)))];
}

/**
 * Compares the name the administrator typed with the name the bank returned.
 * Banks reorder names and drop middle names, so the comparison is on word sets:
 * exact = same words; partial = at least two shared words, or one word that appears in the other name; mismatch = otherwise.
 * "partial" is still shown to the administrator, who must confirm the bank's name before anything is saved.
 */
export function matchNames(submitted: string, resolved: string): NameMatch {
  const a = nameTokens(submitted), b = nameTokens(resolved);
  if (!a.length || !b.length) return "mismatch";
  const bSet = new Set(b);
  const shared = a.filter((t) => bSet.has(t)).length;
  if (shared === a.length && shared === b.length) return "exact";
  if (shared >= 2) return "partial";
  if (shared === 1 && Math.min(a.length, b.length) === 1) return "partial";
  return "mismatch";
}

/** Nigerian bank account numbers (NUBAN) are exactly 10 digits. Spaces and dashes typed by the user are ignored. */
export function normalizeAccountNumber(raw: string): string | null {
  const digits = raw.replace(/[\s-]/g, "");
  return /^\d{10}$/.test(digits) ? digits : null;
}

export const maskAccountNumber = (n: string) => `******${n.slice(-4)}`;

/** Same comparison used to confirm that the name the administrator approved is still the name the bank returns. */
export const sameName = (a: string, b: string) => nameTokens(a).join(" ") === nameTokens(b).join(" ");
