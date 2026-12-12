import Anthropic from "@anthropic-ai/sdk";
import { logAiUsage } from "@/lib/aiUsage";
import { extractJson } from "@/lib/social/extractJson";

// Separate from linkedinGenerator.ts on purpose. That one writes product posts
// for the Revalor LLC COMPANY page (insight/story/promo, pitch-aware). This
// writes a numbered series of practical-AI *lessons* for Steve's PERSONAL
// profile: teach one technique a reader can use today, no product pitch. The
// series is "AI in Practice"; each lesson is numbered and must not repeat a
// technique already covered.

export interface GeneratedLinkedInLesson {
  // A short label of the technique taught, stored so later lessons don't repeat it.
  topic: string;
  hook: string;
  caption: string;
  hashtags: string[];
}

const SYSTEM_PROMPT = `You write a numbered LinkedIn series called "AI in Practice" for the personal profile of the founder of Revalor, a small veteran-owned software company. Each post TEACHES one practical AI technique a working professional can use that same day. This is value, not a pitch.

Voice:
- First person. A real operator who builds with AI every day, showing how they actually do something — not a guru, not a brand account.
- Plain and concrete. Specific tools, specific steps, a real before/after. No hype, no "game-changer", no "unlock".

The one technique:
- Pick ONE small, genuinely useful technique (a prompting pattern, a way to structure a task for an AI, a cheap automation, a check that catches AI mistakes, a workflow habit). It must be something the reader can try immediately, not a trend take.
- Teach it so they could do it after reading: the problem it solves, the steps, and a concrete example. Accuracy matters — never invent a product capability, a benchmark, or a feature that doesn't exist.

Hook rules:
- First line names the real problem or the payoff, never the series label. It must stand alone (<=100 chars) because LinkedIn hides the rest behind "see more".

Format:
- caption: 3-6 short paragraphs of plain text (the hook is NOT repeated at the start). Open the body with the series label and this lesson's number exactly: "AI in Practice · Lesson {{N}}". Walk through the technique with concrete steps or a short example. At most one or two emoji. No hashtags in the body. No markdown.
- Optionally ONE short closing line of founder context is allowed (e.g. "I build this kind of automation at Revalor"), but no call to action and no link — this is a lesson, not an ad.
- End the caption with a single short teaser line for the next lesson ("Next: ...").
- hashtags: 3-5 professional, lowercase, no "#", relevant to practical AI / the technique.
- topic: 2-6 words naming the technique (for your records, so future lessons don't repeat it).`;

const OUTPUT_RULES = `Output ONLY a JSON object, no prose, no markdown fences: { "topic": string, "hook": string, "caption": string, "hashtags": string[] }.`;

export async function generateLinkedInLesson(params: {
  lessonNumber: number;
  covered?: string[];
  topic?: string;
}): Promise<GeneratedLinkedInLesson> {
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  const system = `${SYSTEM_PROMPT.replace("{{N}}", String(params.lessonNumber))}\n\n${OUTPUT_RULES}`;

  const coveredLine =
    params.covered && params.covered.length
      ? `\n\nAlready covered in earlier lessons — do NOT repeat any of these, pick a different technique:\n${params.covered.map((t) => `- ${t}`).join("\n")}`
      : "";
  const userPrompt = params.topic
    ? `Write Lesson ${params.lessonNumber}. Teach this technique: ${params.topic}.${coveredLine}`
    : `Write Lesson ${params.lessonNumber}. Pick one practical AI technique worth teaching.${coveredLine}`;

  const message = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 1200,
    system,
    messages: [{ role: "user", content: userPrompt }],
  });

  await logAiUsage({
    source: "linkedin_lesson_generate",
    model: "claude-sonnet-4-6",
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
  });

  const block = message.content[0];
  const text = block?.type === "text" ? block.text : "";
  const parsed = extractJson<GeneratedLinkedInLesson>(text, /\{[\s\S]*\}/, "LinkedIn lesson generation");
  return {
    topic: String(parsed.topic ?? params.topic ?? "").slice(0, 120),
    hook: String(parsed.hook ?? "").slice(0, 100),
    caption: String(parsed.caption ?? ""),
    hashtags: Array.isArray(parsed.hashtags) ? parsed.hashtags.map((h) => String(h).replace(/^#/, "").toLowerCase()) : [],
  };
}
