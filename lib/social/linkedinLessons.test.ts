import { describe, it, expect } from "vitest";
import { nextLessonNumber, coveredTopics } from "./linkedinLessons";

describe("nextLessonNumber", () => {
  it("starts at 1 when there are no lessons", () => {
    expect(nextLessonNumber([])).toBe(1);
  });
  it("is one past the highest number, regardless of order", () => {
    expect(nextLessonNumber([{ lesson_number: 1 }, { lesson_number: 3 }, { lesson_number: 2 }])).toBe(4);
  });
});

describe("coveredTopics", () => {
  const rows = [
    { lesson_number: 1, topic: "Prompt chaining", hook: "h1" },
    { lesson_number: 3, topic: null, hook: "Stop AI drifting in long chats" },
    { lesson_number: 2, topic: "   ", hook: "   " }, // blank -> skipped
    { lesson_number: 4, topic: "Prompt chaining", hook: "dup" }, // dup topic -> skipped
  ];
  it("returns labels newest first, topic preferred then hook, blanks and dups dropped", () => {
    expect(coveredTopics(rows)).toEqual(["Prompt chaining", "Stop AI drifting in long chats"]);
  });
  it("respects the limit", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ lesson_number: i + 1, topic: `t${i + 1}`, hook: null }));
    expect(coveredTopics(many, 15)).toHaveLength(15);
    expect(coveredTopics(many, 15)[0]).toBe("t20");
  });
});
