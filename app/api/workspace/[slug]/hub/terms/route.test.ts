import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { CURRENT_TERMS_VERSION } from "@/lib/hub/legal";

vi.mock("server-only", () => ({}));
let owner = true;
let signup: Record<string, unknown> | null = { email: "sam@example.com", status: "active", tier: "page", billing: "monthly", workspace_id: "ws-1" };
let latest: string | null = "2026-12-18";
const recorded: Record<string, unknown>[] = [];
vi.mock("@/lib/modules/ownerApi", () => ({
  requireOwner: async () => (owner ? { workspace: { id: "ws-1", slug: "acme" } } : { error: NextResponse.json({ error: "Only workspace owners can do that." }, { status: 403 }) }),
}));
vi.mock("@/lib/hub/signupServer", () => ({ getSignupForWorkspace: async () => signup }));
vi.mock("@/lib/hub/acceptanceServer", async (orig) => ({
  ...(await orig<typeof import("@/lib/hub/acceptanceServer")>()),
  latestAcceptedTermsVersion: async () => latest,
  recordAcceptance: async (i: Record<string, unknown>) => { recorded.push(i); return "id"; },
}));

import { GET as rawGet, POST as rawPost } from "./route";

// requireOwner's return type makes `auth.error` look optional, so the handlers' types include undefined; at runtime they always answer.
const GET = async (...a: Parameters<typeof rawGet>) => (await rawGet(...a))!;
const POST = async (...a: Parameters<typeof rawPost>) => (await rawPost(...a))!;

const props = { params: Promise.resolve({ slug: "acme" }) };
const post = (body: unknown, origin = "http://localhost") =>
  new NextRequest("http://localhost/api/workspace/acme/hub/terms", { method: "POST", headers: { "content-type": "application/json", origin, "x-forwarded-for": "203.0.113.9", "user-agent": "vitest" }, body: JSON.stringify(body) });

beforeEach(() => {
  owner = true;
  signup = { email: "sam@example.com", status: "active", tier: "page", billing: "monthly", workspace_id: "ws-1" };
  latest = "2026-12-18";
  recorded.length = 0;
});

describe("GET /hub/terms", () => {
  it("says acceptance is required for an active customer on an old version", async () => {
    const j = await (await GET(new NextRequest("http://localhost/x"), props)).json();
    expect(j).toMatchObject({ required: true, acceptedVersion: "2026-12-18", currentVersion: CURRENT_TERMS_VERSION });
  });
  it("is not required when up to date, and not for a cancelling customer", async () => {
    latest = "2026-12-20";
    expect((await (await GET(new NextRequest("http://localhost/x"), props)).json()).required).toBe(false);
    latest = "2026-12-18"; signup = { ...signup!, status: "canceling" };
    expect((await (await GET(new NextRequest("http://localhost/x"), props)).json()).required).toBe(false);
  });
  it("is refused for non-owners", async () => {
    owner = false;
    expect((await GET(new NextRequest("http://localhost/x"), props)).status).toBe(403);
  });
});

describe("POST /hub/terms", () => {
  it("records one reacceptance row with the plan from the server, not the browser", async () => {
    const res = await POST(post({ version: CURRENT_TERMS_VERSION, tier: "pro", billing: "yearly", email: "evil@x.co" }), props);
    expect(res.status).toBe(200);
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({ email: "sam@example.com", tier: "page", billing: "monthly", source: "reacceptance", customerId: "ws-1", ip: "203.0.113.9" });
  });
  it("refuses a stale or missing version and writes nothing", async () => {
    expect((await POST(post({ version: "2026-12-19" }), props)).status).toBe(409);
    expect((await POST(post({}), props)).status).toBe(409);
    expect(recorded).toHaveLength(0);
  });
  it("does nothing when no acceptance is needed", async () => {
    latest = "2026-12-20";
    const j = await (await POST(post({ version: CURRENT_TERMS_VERSION }), props)).json();
    expect(j).toMatchObject({ ok: true, already: true });
    expect(recorded).toHaveLength(0);
  });
  it("refuses a cross-site request and a non-owner", async () => {
    expect((await POST(post({ version: CURRENT_TERMS_VERSION }, "https://evil.example"), props)).status).toBe(403);
    owner = false;
    expect((await POST(post({ version: CURRENT_TERMS_VERSION }), props)).status).toBe(403);
    expect(recorded).toHaveLength(0);
  });
});
