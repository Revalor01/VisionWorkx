import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

vi.mock("server-only", () => ({}));
let allowed = true;
let found = true;
vi.mock("@/lib/hub/adminServer", () => ({
  hubAdminGate: async () => (allowed ? null : NextResponse.json({ error: "Unauthorized" }, { status: 401 })),
  bad: (error: string, status = 400) => NextResponse.json({ error }, { status }),
}));
vi.mock("@/lib/hub/acceptanceRecord", () => ({
  buildAcceptanceRecord: async () => (found ? { generated_at: "t", note: "n", signup: { business: "Acme", email: "a@b.co" }, acceptances: [], documents: { terms: {}, privacy: {} }, current_versions: { terms: "x", privacy: "y" } } : null),
  renderRecordHtml: () => "<html>record</html>",
}));

import { GET } from "./route";

const ID = "11111111-1111-1111-1111-111111111111";
const call = (id: string, q = "") => GET(new NextRequest(`http://localhost/api/admin/hub/signups/${id}/acceptance-record${q}`), { params: Promise.resolve({ id }) });

beforeEach(() => { allowed = true; found = true; });

describe("GET acceptance-record", () => {
  it("is locked behind the Hub admin gate", async () => {
    allowed = false;
    expect((await call(ID)).status).toBe(401);
  });
  it("downloads JSON by default", async () => {
    const res = await call(ID);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("content-disposition")).toContain(`hub-acceptance-record-${ID}.json`);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()).signup.business).toBe("Acme");
  });
  it("serves a printable page for format=html, with a locked-down CSP", async () => {
    const res = await call(ID, "?format=html");
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(await res.text()).toBe("<html>record</html>");
  });
  it("404s for a malformed id or an unknown signup", async () => {
    expect((await call("not-an-id")).status).toBe(404);
    found = false;
    expect((await call(ID)).status).toBe(404);
  });
});
