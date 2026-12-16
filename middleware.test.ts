import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "./middleware";
import { resetSiteLookupCache } from "./lib/hub/siteLookup";

// go.revalorllc.com only serves /go/<code>; everything else on that host
// goes to revalorllc.com. Other hosts are unaffected.
const req = (url: string) => new NextRequest(url, { headers: { host: new URL(url).host } });

describe("short-link host", () => {
  it("lets /go/<code> through", async () => {
    const res = await middleware(req("https://go.revalorllc.com/go/AbC123x"));
    expect(res.headers.get("location")).toBeNull();
  });

  it.each(["/", "/admin", "/login", "/api/admin/marketing/campaigns", "/go", "/go/bad-code!"])("sends %s on the short host to revalorllc.com", async (path) => {
    const res = await middleware(req(`https://go.revalorllc.com${path}`));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://revalorllc.com/");
  });

  it("also locks the fully-qualified host (trailing dot) and any port", async () => {
    for (const host of ["go.revalorllc.com.", "GO.revalorllc.com:443"]) {
      const res = await middleware(new NextRequest("https://go.revalorllc.com/admin", { headers: { host } }));
      expect(res.headers.get("location")).toBe("https://revalorllc.com/");
    }
  });

  it("doesn't touch /go/ links on the app's own host", async () => {
    const res = await middleware(req("https://vision-workx.vercel.app/go/AbC123x"));
    expect(res.headers.get("location")).toBeNull();
  });
});

describe("Revalor Hub host", () => {
  it.each([
    ["/", "/hub"],
    ["/b/acme", "/hub/b/acme"],
    ["/admin", "/hub/admin"],
    ["/login", "/hub/login"],
    ["/api/admin/modules", "/hub/api/admin/modules"],
    ["/sitemap.xml", "/hub/sitemap.xml"],
  ])("serves %s on the Hub host from %s", async (path, internal) => {
    const res = await middleware(req(`https://directory.revalorllc.com${path}`));
    expect(res.headers.get("location")).toBeNull();
    expect(new URL(res.headers.get("x-middleware-rewrite")!).pathname).toBe(internal);
  });

  it("doesn't rewrite on the app's own host", async () => {
    const res = await middleware(req("https://vision-workx.vercel.app/hub/b/acme"));
    expect(res.headers.get("x-middleware-rewrite")).toBeNull();
  });
});

describe("Revalor Hub microsites", () => {
  beforeEach(() => resetSiteLookupCache());
  it("sends an unknown site name to the friendly 404", async () => {
    const res = await middleware(req("https://nobody.sites.revalorllc.com/"));
    expect(new URL(res.headers.get("x-middleware-rewrite")!).pathname).toBe("/sites/_unknown");
  });

  it("serves a live microsite from /sites/<slug>", async () => {
    const { vi } = await import("vitest");
    vi.stubEnv("NEXT_PUBLIC_MODULES_SUPABASE_URL", "https://db.test");
    vi.stubEnv("NEXT_PUBLIC_MODULES_SUPABASE_ANON_KEY", "anon");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([{ slug: "acme", tier: "microsite" }]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const res = await middleware(req("https://acme.sites.revalorllc.com/sitemap.xml"));
      expect(new URL(res.headers.get("x-middleware-rewrite")!).pathname).toBe("/sites/acme/sitemap.xml");
      expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain("subdomain=eq.acme");
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("a Listing-tier business gets no microsite", async () => {
    const { vi } = await import("vitest");
    vi.stubEnv("NEXT_PUBLIC_MODULES_SUPABASE_URL", "https://db.test");
    vi.stubEnv("NEXT_PUBLIC_MODULES_SUPABASE_ANON_KEY", "anon");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{ slug: "acme", tier: "listing" }]), { status: 200 })));
    try {
      const res = await middleware(req("https://acme.sites.revalorllc.com/"));
      expect(new URL(res.headers.get("x-middleware-rewrite")!).pathname).toBe("/sites/_unknown");
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });
});
