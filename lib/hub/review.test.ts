import { describe, expect, it } from "vitest";
import { actionAllowed, canSubmit, ownerEmail, parseReviewAction, reviewCard, submissionGaps } from "./review";

const profile = { business_name: "Harbor Line", tagline: "", about: "Family-run plumbing in Kent County with same-day service.", phone: "302-555-0100", email: "", website_url: "", street: "", city: "Dover", region: "DE", postal_code: "", show_address: true, service_area: [], socials: {}, veteran_owned: false, logo_url: "", hero_url: "" };

describe("submissionGaps", () => {
  it("is empty for a complete listing", () => {
    expect(submissionGaps({ profile, categories: ["plumbing"] })).toEqual([]);
  });
  it("lists what's missing", () => {
    const gaps = submissionGaps({ profile: { ...profile, about: "Short.", phone: "", city: "" }, categories: [] });
    expect(gaps).toEqual(["A category", "A description (at least 40 characters)", "A phone number or email for customers", "Your town or the area you serve"]);
  });
  it("accepts an email instead of a phone and a service area instead of a town", () => {
    expect(submissionGaps({ profile: { ...profile, phone: "", email: "a@b.co", city: "", service_area: ["Dover"] }, categories: ["plumbing"] })).toEqual([]);
  });
});

describe("review states", () => {
  it("lets owners submit only from incomplete or needs_changes", () => {
    expect(canSubmit("incomplete")).toBe(true);
    expect(canSubmit("needs_changes")).toBe(true);
    expect(canSubmit("pending")).toBe(false);
    expect(canSubmit("approved")).toBe(false);
  });
  it("sends back only pending listings; approves anything not yet approved", () => {
    expect(actionAllowed("send_back", "pending")).toBe(true);
    expect(actionAllowed("send_back", "incomplete")).toBe(false);
    expect(actionAllowed("approve", "pending")).toBe(true);
    expect(actionAllowed("approve", "approved")).toBe(false);
  });
  it("cards say live first, then the review state, with the note when sent back", () => {
    expect(reviewCard("active", "pending", null)?.tone).toBe("live");
    expect(reviewCard("draft", "needs_changes", "Add a real photo")?.body).toBe("Add a real photo");
    expect(reviewCard("draft", "pending", null)?.title).toBe("Submitted for review");
    expect(reviewCard("draft", "incomplete", null)?.title).toBe("Finish your listing");
    expect(reviewCard("paused", "approved", null)?.tone).toBe("off");
    expect(reviewCard("draft", "approved", null)).toBeNull();
  });
});

describe("parseReviewAction", () => {
  it("accepts approve and send_back with a note", () => {
    expect(parseReviewAction({ action: "approve" })).toEqual({ ok: true, value: { action: "approve" } });
    expect(parseReviewAction({ action: "send_back", note: "  Add hours  " })).toEqual({ ok: true, value: { action: "send_back", note: "Add hours" } });
  });
  it("needs a note to send back, at most 1000 characters", () => {
    expect(parseReviewAction({ action: "send_back", note: " " }).ok).toBe(false);
    expect(parseReviewAction({ action: "send_back", note: "x".repeat(1001) }).ok).toBe(false);
    expect(parseReviewAction({ action: "delete" }).ok).toBe(false);
    expect(parseReviewAction(null).ok).toBe(false);
  });
});

describe("ownerEmail", () => {
  it("includes the note and the editor link when sent back", () => {
    const m = ownerEmail("needs_changes", { business: "Harbor Line", profileUrl: "https://h/b/x", editorUrl: "https://a/workspace/x/hub", note: "Add hours" });
    expect(m.text).toContain("Add hours");
    expect(m.text).toContain("https://a/workspace/x/hub");
  });
  it("links the live profile when approved", () => {
    expect(ownerEmail("approved", { business: "Harbor Line", profileUrl: "https://h/b/x", editorUrl: "e" }).text).toContain("https://h/b/x");
  });
});
