import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
}
const files = walk("src/app").map((f) => f.split("\\").join("/"));
const payout = files.filter((f) => /payout/i.test(f));

describe("payout account exposure", () => {
  it("exists only inside the authenticated admin area", () => {
    expect(payout.length).toBeGreaterThan(0);
    for (const f of payout) expect(f.startsWith("src/app/admin/(protected)/") || f.startsWith("src/app/api/admin/")).toBe(true);
  });
  it("wraps every payout API handler in adminRoute and restricts it to the owner", () => {
    for (const f of payout.filter((p) => p.startsWith("src/app/api/") && p.endsWith("route.ts"))) {
      const src = readFileSync(f, "utf8");
      expect(src).toContain("adminRoute(");
      expect(src).toContain("requireOwner(");
      expect(src).not.toMatch(/export (async )?function (GET|POST|PUT|DELETE)/);
    }
  });
  it("is never part of the public config response or the generic settings definitions", () => {
    expect(readFileSync("src/app/api/public/config/route.ts", "utf8")).not.toMatch(/payout|subaccount/i);
    expect(readFileSync("src/services/settings.service.ts", "utf8")).not.toMatch(/payout/i);
  });
  it("never reads the Paystack secret or subaccount settings from client components", () => {
    for (const f of files.concat(walk("src/components").map((p) => p.split("\\").join("/")))) {
      if (!/\.tsx?$/.test(f)) continue;
      const src = readFileSync(f, "utf8");
      if (/^\s*["']use client["']/.test(src)) expect(src).not.toMatch(/PAYSTACK_SECRET_KEY|PAYSTACK_SUBACCOUNT_CODE|ENITIN_OWNER_NOTIFICATION_EMAIL/);
    }
  });
});
