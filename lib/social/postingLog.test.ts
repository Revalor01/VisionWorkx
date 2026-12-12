import { describe, expect, it } from "vitest";
import { buildLog, toLogEntry, type LogRow } from "./postingLog";

const row = (o: Partial<LogRow>): LogRow => ({
  id: "1", brand_id: "b", platform: "tiktok", status: "posted", hook: null, caption: "Hello  world",
  posted_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:05:00Z", failure_reason: null, ...o,
});

describe("postingLog", () => {
  it("uses posted_at for successes and updated_at for failures", () => {
    expect(toLogEntry(row({}))!.at).toBe("2026-12-01T10:00:00Z");
    const f = toLogEntry(row({ status: "failed", failure_reason: "boom" }))!;
    expect(f.at).toBe("2026-12-01T10:05:00Z");
    expect(f.reason).toBe("boom");
  });
  it("ignores drafts and scheduled rows", () => {
    expect(toLogEntry(row({ status: "scheduled" }))).toBeNull();
  });
  it("sorts newest first and caps", () => {
    const log = buildLog([row({ id: "a" }), row({ id: "b", posted_at: "2026-12-02T00:00:00Z" }), row({ id: "c", status: "draft" })], 1);
    expect(log.map((e) => e.id)).toEqual(["b"]);
  });
});
