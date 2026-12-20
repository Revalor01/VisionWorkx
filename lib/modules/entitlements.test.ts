import { describe, expect, it } from "vitest";
import { applyDemoView, computeAccess, isDemoWorkspace, isHubOnly, parseDemoView, serializeDemoView, type AccessInput } from "./entitlements";

const base: AccessInput = { billingStatus: "active", inHub: false, isOwner: true, hasBookingModule: true, hasAnyModule: true };

describe("computeAccess", () => {
  it("a Modules customer keeps the full Modules menu and sees Hub locked", () => {
    expect(computeAccess(base)).toEqual({ submissions: "included", bookings: "included", modules: "included", emails: "included", hub: "locked" });
  });
  it("hides Bookings when there is no booking module, as before", () => {
    expect(computeAccess({ ...base, hasBookingModule: false }).bookings).toBe("hidden");
  });
  it("a Hub-only customer has Hub open and Modules locked", () => {
    const hubOnly = { ...base, billingStatus: "none", inHub: true, hasAnyModule: false, hasBookingModule: false };
    expect(isHubOnly(hubOnly)).toBe(true);
    expect(computeAccess(hubOnly)).toEqual({ submissions: "locked", bookings: "locked", modules: "locked", emails: "locked", hub: "included" });
  });
  it("a Hub customer who also pays for Modules (or built modules) keeps both", () => {
    expect(computeAccess({ ...base, inHub: true }).hub).toBe("included");
    expect(isHubOnly({ ...base, inHub: true, billingStatus: "none", hasAnyModule: true })).toBe(false);
  });
  it("never locks Modules out of a workspace that isn't in the Hub", () => {
    expect(isHubOnly({ ...base, billingStatus: "none", hasAnyModule: false })).toBe(false);
    expect(computeAccess({ ...base, billingStatus: "canceled" }).submissions).toBe("included");
  });
  it("hides the Hub entry from staff in a Hub workspace", () => {
    expect(computeAccess({ ...base, inHub: true, isOwner: false }).hub).toBe("hidden");
  });
});

describe("demo views", () => {
  it("defaults to everything open and ignores junk", () => {
    expect(parseDemoView(undefined)).toEqual({ kind: "all" });
    expect(parseDemoView("nonsense")).toEqual({ kind: "all" });
    expect(Object.values(applyDemoView(parseDemoView("all"))).every((a) => a === "included")).toBe(true);
  });
  it("plan views open Modules and lock Hub; hub view does the reverse", () => {
    expect(applyDemoView(parseDemoView("growth"))).toMatchObject({ submissions: "included", emails: "included", hub: "locked" });
    expect(applyDemoView(parseDemoView("hub"))).toMatchObject({ submissions: "locked", hub: "included" });
  });
  it("custom views mask only known options and round-trip", () => {
    const v = parseDemoView("custom:bookings.emails.bogus.bookings");
    expect(v).toEqual({ kind: "custom", masked: ["bookings", "emails"] });
    expect(applyDemoView(v)).toMatchObject({ bookings: "hidden", emails: "hidden", submissions: "included" });
    expect(parseDemoView(serializeDemoView(v))).toEqual(v);
  });
  it("only the demo workspace has a view bar", () => {
    expect(isDemoWorkspace("revalor-demo")).toBe(true);
    expect(isDemoWorkspace("acme-plumbing")).toBe(false);
  });
});
