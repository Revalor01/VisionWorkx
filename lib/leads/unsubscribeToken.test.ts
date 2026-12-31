import { createHmac } from "crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

describe("lead unsubscribe token", () => {
  let tokens: typeof import("./unsubscribeToken");
  const body = Buffer.from(JSON.stringify({ leadId: "abc" })).toString("base64url");
  const signedWith = (secret: string) => `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;

  beforeAll(async () => {
    vi.stubEnv("MARKETING_UNSUBSCRIBE_SECRET", "old-secret");
    vi.stubEnv("LEAD_UNSUBSCRIBE_SECRET", "admin-secret");
    vi.resetModules();
    tokens = await import("./unsubscribeToken");
  });
  afterAll(() => vi.unstubAllEnvs());

  it("keeps links from earlier emails working", () => {
    expect(tokens.verifyLeadUnsubscribeToken(tokens.signLeadUnsubscribeToken({ leadId: "abc" }))).toEqual({ leadId: "abc" });
    expect(tokens.verifyLeadUnsubscribeToken(signedWith("old-secret"))).toEqual({ leadId: "abc" });
  });

  it("accepts links signed by Revalor Admin", () => {
    expect(tokens.verifyLeadUnsubscribeToken(signedWith("admin-secret"))).toEqual({ leadId: "abc" });
  });

  it("rejects anything else", () => {
    expect(tokens.verifyLeadUnsubscribeToken(signedWith("wrong"))).toBeNull();
    expect(tokens.verifyLeadUnsubscribeToken(body)).toBeNull();
  });
});
