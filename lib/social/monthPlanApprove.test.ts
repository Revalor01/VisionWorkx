import { describe, expect, it } from "vitest";
import { classifyForRelease } from "./monthPlanApprove";

const now = new Date("2026-12-10T12:00:00Z");
const base = { platform: "facebook" as const, caption: "Hello", risk_level: "low" as const, scheduled_at: "2026-12-12T14:00:00Z", video_asset_id: null, image_path: null };
const ctx = { now, readyVideoIds: new Set(["v1"]), bannedWords: ["guaranteed"] };

describe("classifyForRelease", () => {
  it("schedules a plain Facebook post", () => expect(classifyForRelease(base, ctx)).toEqual({ action: "schedule" }));
  it("holds high-risk posts", () => expect(classifyForRelease({ ...base, risk_level: "high" }, ctx).action).toBe("hold"));
  it("lets medium risk through (the owner has reviewed the month)", () => expect(classifyForRelease({ ...base, risk_level: "medium" }, ctx).action).toBe("schedule"));
  it("holds banned words", () => expect(classifyForRelease({ ...base, caption: "Guaranteed results" }, ctx).action).toBe("hold"));
  it("holds posts whose time has passed or is under 30 minutes away", () => {
    expect(classifyForRelease({ ...base, scheduled_at: "2026-12-10T11:00:00Z" }, ctx).action).toBe("hold");
    expect(classifyForRelease({ ...base, scheduled_at: "2026-12-10T12:10:00Z" }, ctx).action).toBe("hold");
    expect(classifyForRelease({ ...base, scheduled_at: null }, ctx).action).toBe("hold");
  });
  it("holds a post whose video isn't approved and finished", () => {
    expect(classifyForRelease({ ...base, video_asset_id: "other" }, ctx).action).toBe("hold");
    expect(classifyForRelease({ ...base, video_asset_id: "v1" }, ctx).action).toBe("schedule");
  });
  it("holds TikTok and YouTube without a video, schedules them with one", () => {
    expect(classifyForRelease({ ...base, platform: "tiktok" }, ctx).action).toBe("hold");
    expect(classifyForRelease({ ...base, platform: "youtube", video_asset_id: "v1" }, ctx).action).toBe("schedule");
  });
  it("sends Instagram with no picture to the image step first", () => {
    expect(classifyForRelease({ ...base, platform: "instagram" }, ctx)).toEqual({ action: "image_then_schedule" });
    expect(classifyForRelease({ ...base, platform: "instagram", image_path: "p.png" }, ctx).action).toBe("schedule");
  });
});
