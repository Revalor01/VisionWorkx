import { beforeEach, describe, expect, it, vi } from "vitest";
import { CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION } from "@/lib/hub/legal";

const inserts: unknown[] = [];
const signups: unknown[] = [];
let insertError: { message: string } | null = null;
let configured = true;
vi.mock("server-only", () => ({}));
vi.mock("@/lib/hub/eventsServer", () => ({ recordHubEvent: async () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9", "user-agent": "vitest" }) }));
vi.mock("@/lib/modules/supabase", () => ({
  modulesConfigured: () => configured,
  modulesServiceClient: () => ({
    rpc: async () => ({ data: true }),
    from: (table: string) => ({
      insert: (row: unknown) => {
        if (!insertError) (table === "vw_hub_signups" ? signups : inserts).push(row);
        return { select: () => ({ single: async () => (insertError ? { data: null, error: insertError } : { data: { id: `${table}-id` }, error: null }) }) };
      },
    }),
  }),
}));

import { submitEnquiry } from "./actions";

const base = {
  name: "Sam", business: "Sam's Plumbing", email: "sam@example.com", phone: "", plan: "page", billing: "monthly", addon: "none", ready: [],
  acceptedTerms: true, termsVersion: CURRENT_TERMS_VERSION, privacyVersion: CURRENT_PRIVACY_VERSION,
};
const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));

beforeEach(() => {
  inserts.length = 0; signups.length = 0; insertError = null; configured = true; fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  process.env.RESEND_API_KEY = "test-key";
});

describe("submitEnquiry clickwrap", () => {
  it("rejects a request without acceptance and writes and sends nothing", async () => {
    const r = await submitEnquiry({ ...base, acceptedTerms: false });
    expect(r.ok).toBe(false);
    expect(inserts).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("rejects a stale terms version", async () => {
    const r = await submitEnquiry({ ...base, termsVersion: "2020-01-01" });
    expect(r.ok).toBe(false);
    expect(inserts).toHaveLength(0);
  });
  it("writes one full acceptance row, then emails the team and the customer", async () => {
    const r = await submitEnquiry(base);
    expect(r).toEqual({ ok: true });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]).toMatchObject({ email: "sam@example.com", terms_version: CURRENT_TERMS_VERSION, tier: "page", billing_period: "monthly", minimum_term_months: 3, ip_address: "203.0.113.9", user_agent: "vitest", source: "signup" });
    expect(signups).toHaveLength(1);
    expect(signups[0]).toMatchObject({ email: "sam@example.com", tier: "page", billing: "monthly", acceptance_id: "vw_hub_terms_acceptances-id" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("fails the whole signup, and sends no email, when the acceptance row can't be written", async () => {
    insertError = { message: "boom" };
    const r = await submitEnquiry(base);
    expect(r.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("fails when the database isn't configured, rather than skipping the record", async () => {
    configured = false;
    const r = await submitEnquiry(base);
    expect(r.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
