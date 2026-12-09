import Anthropic from "@anthropic-ai/sdk";
import { logAiUsage } from "@/lib/aiUsage";
import { extractJson } from "@/lib/social/extractJson";
import { VIDEO_USD } from "@/lib/social/mediaCost";

// Two-part video series: one Studio idea becomes two 15-second videos (Kling v3.0 tops out at 15s a clip),
// posted as "Part 1" and "Part 2" on consecutive days. Each part is a normal video; nothing is stitched.

export const SERIES_PART_SECONDS = 15;

/** Both parts at the content-video price (VIDEO_USD is for a 10s clip, so per-second × 15 × 2). */
export const SERIES_USD = Math.round(((VIDEO_USD / 10) * SERIES_PART_SECONDS * 2) * 100) / 100;

const SYSTEM_PROMPT = `You split ONE video idea into a two-part series for a text-to-video AI model. Each part is a 15-second vertical social video promoting a Revalor software app.

Rules:
- Write two visual scene descriptions: "part1" and "part2". Each is 2-4 sentences describing what the camera shows, in order.
- Part 1 sets the scene and builds curiosity, and ends on an unresolved moment that makes people want Part 2.
- Part 2 continues straight on: the SAME people, setting, wardrobe and visual style as Part 1, and resolves it by showing the app's real benefit.
- Describe the characters and place the same way in both parts so the two clips look like one story.
- It is software (a mobile/web app), never a physical product. No pills, packaging or supplements.
- Never describe on-screen text, words, or letters - text isn't rendered.
- Output ONLY JSON: { "part1": string, "part2": string }`;

export async function splitSeriesPrompts(params: { idea: string; productName: string }): Promise<{ part1: string; part2: string }> {
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const message = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 700,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: `Product: ${params.productName}\nVideo idea: ${params.idea}\n\nSplit this into Part 1 and Part 2.` }],
  });
  await logAiUsage({ source: "social_studio_subject", model: "claude-sonnet-4-6", inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens });

  const block = message.content[0];
  const parsed = extractJson<{ part1?: unknown; part2?: unknown }>(block?.type === "text" ? block.text : "", /\{[\s\S]*\}/, "Series split");
  const part1 = typeof parsed?.part1 === "string" ? parsed.part1.trim() : "";
  const part2 = typeof parsed?.part2 === "string" ? parsed.part2.trim() : "";
  if (!part1 || !part2) throw new Error("Couldn't split that idea into two parts. Try describing it a little differently.");
  return { part1, part2 };
}

/** "Part 1 of 2" */
export const partLabel = (part: 1 | 2): string => `Part ${part} of 2`;

/**
 * The post text for one part of a series: the hook is tagged (1/2) or (2/2) within its 80-character limit,
 * Part 1 teases Part 2, and Part 2 says which part it is. Pure.
 */
export function labelSeriesPost(post: { hook: string | null; caption: string }, part: 1 | 2): { hook: string; caption: string } {
  const tag = ` (${part}/2)`;
  const hook = `${(post.hook ?? "").slice(0, 80 - tag.length).trimEnd()}${tag}`.trim();
  const caption = part === 1 ? `${post.caption.trimEnd()}\n\nPart 2 drops tomorrow.` : `${partLabel(2)} — ${post.caption.trimStart()}`;
  return { hook, caption };
}

export interface SeriesAsset {
  id: string;
  series_id: string | null;
  series_part: 1 | 2 | null;
  status: string;
  approved_at: string | null;
}

/**
 * The series that are complete and approved: both parts present, both Ready (or Posted) and both approved.
 * Returns part 1's id → part 2's id. Parts of anything else (a lone part, an unapproved pair) are ignored. Pure.
 */
export function approvedSeries(assets: SeriesAsset[]): Record<string, string> {
  const bySeries = new Map<string, SeriesAsset[]>();
  for (const a of assets) if (a.series_id && a.series_part) bySeries.set(a.series_id, [...(bySeries.get(a.series_id) ?? []), a]);
  const out: Record<string, string> = {};
  for (const parts of bySeries.values()) {
    const p1 = parts.find((p) => p.series_part === 1);
    const p2 = parts.find((p) => p.series_part === 2);
    const ok = (p?: SeriesAsset) => !!p && !!p.approved_at && (p.status === "ready" || p.status === "posted");
    if (p1 && p2 && ok(p1) && ok(p2)) out[p1.id] = p2.id;
  }
  return out;
}
