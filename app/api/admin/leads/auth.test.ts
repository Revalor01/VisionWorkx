import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const isAdminRequest = vi.fn<() => Promise<boolean>>();
vi.mock("@/lib/social/adminAuth", () => ({ isAdminRequest: () => isAdminRequest() }));
vi.mock("@/lib/supabase", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/leads/outreach", () => ({ sendOutreachBatch: vi.fn() }));

import { POST as search } from "./search/route";
import { POST as email } from "./email/route";
import { POST as status } from "./status/route";

// An empty body: a signed-in admin gets 400, anyone else 401.
const call = (post: (req: NextRequest) => Promise<Response>) =>
  post(new NextRequest("http://localhost/api/admin/leads", { method: "POST", body: "{}" }));

describe.each([
  ["search", search],
  ["email", email],
  ["status", status],
])("lead %s route", (_name, post) => {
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
