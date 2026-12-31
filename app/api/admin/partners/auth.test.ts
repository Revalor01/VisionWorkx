import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const isAdminRequest = vi.fn<() => Promise<boolean>>();
vi.mock("@/lib/social/adminAuth", () => ({ isAdminRequest: () => isAdminRequest() }));
vi.mock("@/lib/supabase", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/partners/email", () => ({ sendApplicationApprovedEmail: vi.fn(), sendApplicationDeniedEmail: vi.fn() }));

import { POST as decision } from "./decision/route";
import { POST as referralStatus } from "./referrals/status/route";

// An empty body: a signed-in admin gets 400, anyone else 401.
const call = (post: (req: NextRequest) => Promise<Response>) =>
  post(new NextRequest("http://localhost/api/admin/partners", { method: "POST", body: "{}" }));

describe.each([
  ["partner decision", decision],
  ["referral status", referralStatus],
])("%s route", (_name, post) => {
  beforeEach(() => isAdminRequest.mockReset());

  it("rejects non-admins", async () => {
    isAdminRequest.mockResolvedValue(false);
    expect((await call(post)).status).toBe(401);
  });

  it("accepts an admin, including SSO sign-in", async () => {
    isAdminRequest.mockResolvedValue(true);
    expect((await call(post)).status).toBe(400);
  });
});
