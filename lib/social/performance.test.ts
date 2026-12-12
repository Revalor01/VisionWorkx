import { describe, expect, it } from "vitest";
import { platformsToShow } from "./performance";

describe("platformsToShow", () => {
  it("always lists Facebook, Instagram, TikTok and YouTube, even with no posts", () => {
    expect(platformsToShow([])).toEqual(["facebook", "instagram", "tiktok", "youtube"]);
    expect(platformsToShow(["facebook", "facebook"])).toEqual(["facebook", "instagram", "tiktok", "youtube"]);
  });
  it("adds any other platform that has posts after the four", () => {
    expect(platformsToShow(["youtube", "threads", "threads"])).toEqual(["facebook", "instagram", "tiktok", "youtube", "threads"]);
  });
});
