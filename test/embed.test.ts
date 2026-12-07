/**
 * @vitest-environment happy-dom
 * @vitest-environment-options { "settings": { "handleDisabledFileLoadingAsSuccess": true, "navigation": { "disableChildFrameNavigation": true, "disableChildPageNavigation": true, "disableFallbackToSetURL": true } } }
 */
import { readFileSync } from "fs";
import { join } from "path";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

// The embed loader is a plain IIFE served to client sites (public/embed.js).
// We exercise its chat launcher in a DOM so the teaser behaviour is pinned:
// a dismissable "there's a chat here" nudge that the host page can't see
// today. Loaded by eval because it is a browser script, not a module.

const SRC = readFileSync(join(process.cwd(), "public/embed.js"), "utf8");
const ID = "m_0123456789abcdef01";
const DEFAULT_TEASER = "👋 Questions? Chat with us";

// No src attribute: happy-dom refuses to load external scripts and logs an
// error if one is set, and embed.js's originOf falls back to the page origin.
function addScript(attrs: Record<string, string> = {}) {
  const s = document.createElement("script");
  s.setAttribute("data-module", ID);
  s.setAttribute("data-widget", "chat");
  for (const k in attrs) s.setAttribute(k, attrs[k]);
  document.body.appendChild(s);
  return s;
}

function loadEmbed() {
  delete (window as unknown as { VisionWorkx?: unknown }).VisionWorkx;
  // Indirect eval runs the IIFE in global scope (sets window.VisionWorkx).
  (0, eval)(SRC);
}

const teaser = () => document.getElementById("vwc-teaser-" + ID);
const button = () => document.getElementById("vwc-btn-" + ID) as HTMLButtonElement | null;

beforeEach(() => {
  vi.useFakeTimers();
  // Brand-colour fetch in mountChat must not blow up the DOM test.
  (globalThis as unknown as { fetch: unknown }).fetch = () =>
    Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
  document.body.innerHTML = "";
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("chat launcher teaser", () => {
  it("renders a teaser with the default text beside the button", () => {
    addScript();
    loadEmbed();
    const t = teaser();
    expect(t).toBeTruthy();
    expect(t!.textContent).toContain(DEFAULT_TEASER);
    expect(button()).toBeTruthy();
  });

  it("stays hidden until a short delay, then shows", () => {
    addScript();
    loadEmbed();
    expect(teaser()!.getAttribute("data-shown")).toBe("0");
    vi.advanceTimersByTime(6000);
    expect(teaser()!.getAttribute("data-shown")).toBe("1");
  });

  it("uses a custom teaser from the data-teaser attribute", () => {
    addScript({ "data-teaser": "Looking for the right Revalor product?" });
    loadEmbed();
    expect(teaser()!.textContent).toContain("Looking for the right Revalor product?");
  });

  it("shows no teaser when data-teaser is off", () => {
    addScript({ "data-teaser": "off" });
    loadEmbed();
    expect(teaser()).toBeNull();
  });

  it("dismissing hides it and remembers for the session", () => {
    addScript();
    loadEmbed();
    const x = teaser()!.querySelector("button") as HTMLButtonElement;
    x.click();
    expect(teaser()).toBeNull();
    // A fresh load in the same session does not bring it back.
    document.body.innerHTML = "";
    addScript();
    loadEmbed();
    expect(teaser()).toBeNull();
  });

  it("hides the teaser once the chat is opened", () => {
    // Opening the chat appends an <iframe>; happy-dom can't page-load one, so
    // make iframes inert for this test — we're asserting the teaser, not the panel.
    const realCreate = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tag: string) =>
      tag === "iframe" ? realCreate("div") : realCreate(tag)) as typeof document.createElement);
    addScript();
    loadEmbed();
    button()!.click();
    expect(teaser()).toBeNull();
  });

  it("gives the button a visible hover tooltip", () => {
    addScript();
    loadEmbed();
    expect(button()!.getAttribute("title")).toBeTruthy();
  });
});
