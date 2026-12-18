import { describe, expect, it } from "vitest";
import { costBars, savings, tableRows } from "./compare";

describe("microsite vs full website", () => {
  it("computes Hub Page from the live plan price ($29/mo, no setup)", () => {
    expect(costBars(1)[0].total).toBe(348);
    expect(costBars(3)[0].total).toBe(1044);
  });
  it("uses the low-end full-website figures", () => {
    expect(costBars(1)[1].total).toBe(1860);
    expect(costBars(1)[2].total).toBe(5360);
    expect(costBars(3)[1].total).toBe(2580);
  });
  it("shows what Hub Page saves against a freelancer site", () => {
    expect(savings(1)).toBe(1512);
    expect(savings(3)).toBe(1536);
  });
  it("quotes the plan prices in the table", () => {
    const rows = tableRows();
    expect(rows[1].a).toBe("$29 to $89, hosting included");
    expect(rows[0].a).toBe("No setup fee on Hub Page");
  });
});
