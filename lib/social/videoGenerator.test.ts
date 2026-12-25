import { describe, expect, it } from "vitest";
import { MAX_STUDIO_PROMPT_CHARS, MAX_VIDEO_PROMPT_CHARS, PRONUNCIATION, buildContentVideoPrompt } from "./videoGenerator";
import { PRODUCT_KNOWLEDGE } from "./productKnowledge";

const base = { hook: "A business had no website.", caption: "A caption" };

describe("buildContentVideoPrompt length", () => {
  it("never goes over the generator's limit, however long the brand's voice notes are", () => {
    for (const brandName of ["Revalor LLC", "VisionWorkx", "Revalor Kids", "Revalor Wellness"]) {
      for (const n of [0, 500, 700, 900, 1500, 8000]) {
        const p = buildContentVideoPrompt({ ...base, hook: "x".repeat(900), brandName, brandVoiceNotes: "plain words ".repeat(n / 12) });
        expect(p.length).toBeLessThanOrEqual(MAX_VIDEO_PROMPT_CHARS);
      }
    }
  });
  it("shortens only the voice notes: the product facts and rules at the end always survive", () => {
    const p = buildContentVideoPrompt({ ...base, brandName: "Revalor LLC", brandVoiceNotes: "warm and direct ".repeat(300) });
    expect(p).toContain("Brand tone: warm and direct");
    expect(p).toContain(PRONUNCIATION);
    expect(p.endsWith("Do not render any text, words, or letters in the video.")).toBe(true);
  });
  it("leaves short voice notes whole", () => {
    expect(buildContentVideoPrompt({ ...base, brandName: "VisionWorkx", brandVoiceNotes: "Warm, direct" })).toContain("Brand tone: Warm, direct. ");
  });
  it("describes only the post's product when it's known", () => {
    const p = buildContentVideoPrompt({ ...base, brandName: "Revalor LLC", brandVoiceNotes: null, product: "revalor_hub" });
    expect(p).toContain("Revalor Hub:");
    expect(p).not.toContain("Proactive:");
    // A company-wide post has no single product, so it still gets the brand's list.
    expect(buildContentVideoPrompt({ ...base, brandName: "Revalor LLC", brandVoiceNotes: null, product: "revalor" })).toContain("Proactive:");
  });
  it("leaves a useful amount of room for a Studio prompt", () => {
    expect(MAX_STUDIO_PROMPT_CHARS).toBeGreaterThan(1500);
    expect(MAX_STUDIO_PROMPT_CHARS).toBeLessThan(MAX_VIDEO_PROMPT_CHARS);
  });
});

describe("Revalor Hub facts", () => {
  it("says it's live and that the $29 page has no setup fee", () => {
    const text = JSON.stringify(PRODUCT_KNOWLEDGE.revalor_hub);
    expect(text).not.toMatch(/not launched/i);
    expect(text).toContain("Page $29 with no setup fee");
  });
});
