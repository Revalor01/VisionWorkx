import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The cost ceiling is only as good as this read. The fake answers like PostgREST:
// filtering on a column the real table doesn't have is an error, not an empty list.
const sql = readFileSync("supabase/migrations/20240101000120_vw_modules_into_main.sql", "utf8");
const body = sql.split("create table public.vw_receptionist_conversations (")[1].split("\n);")[0];
const columns = [...body.matchAll(/^\s+(\w+)\s/gm)].map((m) => m[1]);

let rows: { cost_usd: number }[] = [];
let broken = false;
vi.mock("./supabase", () => ({
  modulesServiceClient: () => ({
    from: () => {
      const used: string[] = [];
      const q = {
        select: (c: string) => (used.push(c), q),
        eq: (c: string) => (used.push(c), q),
        gte: (c: string) => (used.push(c), q),
        then: (done: (r: unknown) => unknown) => {
          const bad = used.find((c) => !columns.includes(c));
          return done(broken || bad ? { data: null, error: { code: "42703", message: `column ${bad} does not exist` } } : { data: rows, error: null });
        },
      };
      return q;
    },
  }),
}));

const { chatCostThisMonth } = await import("./usage");

describe("month-to-date chat cost", () => {
  beforeEach(() => {
    rows = [{ cost_usd: 50 }, { cost_usd: 70 }];
    broken = false;
  });
  it("adds up this month's conversations using columns the table has", async () => {
    await expect(chatCostThisMonth("ws")).resolves.toBe(120);
  });
  it("never reports $0 spend when the read fails", async () => {
    broken = true;
    await expect(chatCostThisMonth("ws")).rejects.toThrow(/chat cost/);
  });
});
