import { describe, expect, it } from "vitest";
import { cleanableIds, isCleanable } from "./draftCleanup";

const campaign = new Set(["c1"]);

describe("isCleanable", () => {
  it("offers a plain draft", () => expect(isCleanable({ id: "a", status: "draft", month_plan_id: null }, campaign)).toBe(true));
  it("keeps plan drafts", () => expect(isCleanable({ id: "a", status: "draft", month_plan_id: "p" }, campaign)).toBe(false));
  it("keeps campaign posts", () => expect(isCleanable({ id: "c1", status: "draft", month_plan_id: null }, campaign)).toBe(false));
  it("keeps anything not a draft", () => {
    for (const status of ["approved", "scheduled", "posted", "failed"]) {
      expect(isCleanable({ id: "a", status, month_plan_id: null }, campaign)).toBe(false);
    }
  });
  it("filters a list", () => {
    const rows = [
      { id: "a", status: "draft", month_plan_id: null },
      { id: "b", status: "draft", month_plan_id: "p" },
      { id: "c1", status: "draft", month_plan_id: null },
    ];
    expect(cleanableIds(rows, campaign).map((r) => r.id)).toEqual(["a"]);
  });
});
