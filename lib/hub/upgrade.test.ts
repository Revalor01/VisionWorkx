import { describe, expect, it } from "vitest";
import { isStepUp, parseUpgrade } from "./upgrade";

describe("hub upgrades", () => {
  it("only paid plans parse; yearly falls back to monthly where there is no yearly price", () => {
    expect(parseUpgrade({ plan: "plus", billing: "yearly" })).toEqual({ ok: true, value: { plan: "plus", billing: "yearly" } });
    expect(parseUpgrade({ plan: "page" })).toEqual({ ok: true, value: { plan: "page", billing: "monthly" } });
    expect(parseUpgrade({ plan: "listing" }).ok).toBe(false);
    expect(parseUpgrade({ plan: "gold" }).ok).toBe(false);
    expect(parseUpgrade(null).ok).toBe(false);
  });

  it("an upgrade must be a step up", () => {
    expect(isStepUp("listing", "page")).toBe(true);
    expect(isStepUp("listing", "pro")).toBe(true);
    expect(isStepUp("microsite", "plus")).toBe(true);
    expect(isStepUp("microsite", "page")).toBe(false);
    expect(isStepUp("microsite", "pro")).toBe(true);
    expect(isStepUp("pro", "pro")).toBe(false);
    expect(isStepUp("pro", "page")).toBe(false);
  });
});
