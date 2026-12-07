import { describe, expect, it, vi } from "vitest";
vi.mock("./supabase", () => ({ modulesServiceClient: vi.fn() }));
import { sumCostUsd } from "./usage";

describe("sumCostUsd (chat cost aggregation)", () => {
  it("sums cost_usd and treats null as 0", () => {
    expect(sumCostUsd([{ cost_usd: 0.01 }, { cost_usd: null }, { cost_usd: 0.02 }])).toBeCloseTo(0.03, 10);
  });
  it("is 0 for no rows", () => {
    expect(sumCostUsd([])).toBe(0);
  });
  it("is 0 when every row is null", () => {
    expect(sumCostUsd([{ cost_usd: null }, { cost_usd: null }])).toBe(0);
  });
});
