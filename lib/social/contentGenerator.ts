import Anthropic from "@anthropic-ai/sdk";
import { logAiUsage } from "@/lib/aiUsage";
import { extractJson } from "@/lib/social/extractJson";
import { formatProductKnowledge, productFactsForBrand } from "@/lib/social/productKnowledge";
import { aiQuizCtaInstruction } from "@/lib/social/aiQuizCta";
import type { SocialPlatform, SocialVideoProduct } from "@/lib/database.types";
import { freeOfferInstruction } from "@/lib/social/freeOffers";

export interface GeneratedPost {
  platform: SocialPlatform;
  hook: string;
  caption: string;
  hashtags: string[];
  riskLevel: "low" | "medium" | "high";
}

const MAX_POSTS_PER_CALL = 14; // ~2 weeks of daily posts — keeps one Claude call cheap and reliable

const SYSTEM_PROMPT = `You write social media content for Revalor LLC's own products. Write like a founder posting about something they genuinely built, not a generic marketing account.

Rules:
- Each post needs a distinct angle — don't just reword the same idea across posts
- HARD RULE: every post promotes one specific product by name — never just the brand. Name the product in the hook and in the first sentence of the caption (Facebook/Instagram hide everything after ~125 characters; videos show only the hook as the title)
- hook: a short, scroll-stopping first line (<=80 chars)
- caption: the full post body, platform-appropriate length (Instagram can run longer/more personal; Facebook can be a bit more direct/informational; TikTok should be short and punchy — a sentence or two, trend-aware tone, not a paragraph; YouTube's caption becomes the video description — write it like a real description with context, not a punchy hook, since the hook already covers that role as the video title)
- hashtags: 3-8 relevant tags, no "#" prefix in the output, lowercase
- No generic filler ("Check this out!", "Exciting news!") — be specific about what the product actually does
- When product facts are provided, they are the source of truth: describe only the capabilities, plans, prices, and trials listed there. If the voice notes or topics describe a product differently (older positioning), follow the product facts. Never invent features, prices, or free tiers that aren't listed
- Respect the brand voice notes provided exactly — they describe how this specific brand should sound
- riskLevel: rate each post "low" (factual, supportive, no claims), "medium" (soft claims or urgency), or "high" (strong claims, controversial, or sensitive topic) — this drives an automated approval gate, so rate honestly rather than defaulting to "low"

Output ONLY a JSON array, no prose, no markdown fences. Each element: { "platform": "facebook"|"instagram"|"tiktok"|"youtube", "hook": string, "caption": string, "hashtags": string[], "riskLevel": "low"|"medium"|"high" }. For "youtube", hook doubles as the video title (<=80 chars, well under YouTube's 100-char cap).`;

export async function generateContentCalendar(params: {
  brandName: string;
  voiceNotes: string | null;
  platforms: SocialPlatform[];
  postCount: number;
  topics?: string[];
  // Per-platform identity to use instead of brandName/voiceNotes above -
  // e.g. TikTok posts need to be voiced as a different brand than the one
  // that owns the rest of this batch. See connectedPlatforms.tiktokContentOverride.
  platformOverrides?: Partial<Record<SocialPlatform, { brandName: string; voiceNotes: string | null }>>;
  // Products a live Renaissance campaign covers: their display names (told to the model to avoid)…
  avoidProducts?: string[];
  // …and the brand's covered product keys (dropped from the product facts).
  excludeProducts?: string[];
  // Write every post about this one product only (e.g. a weekly per-app post).
  focusProduct?: string;
  // Free offers (free plan / free trial) for the products these posts may cover — promoted in every post.
  freeOffers?: { name: string; offer: string }[];
  // Take the product facts from exactly these products instead of the brand's own list
  // (the monthly planner writes Revalor LLC posts about products the brand row doesn't list, e.g. Sanctum).
  factsFor?: SocialVideoProduct[];
}): Promise<GeneratedPost[]> {
  const { brandName, voiceNotes, platforms, postCount, topics, platformOverrides, avoidProducts, excludeProducts, focusProduct, freeOffers, factsFor } = params;
  const count = Math.min(postCount, MAX_POSTS_PER_CALL);

  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  const overrideNotes = platformOverrides
    ? Object.entries(platformOverrides)
        .map(
          ([platform, identity]) =>
            `IMPORTANT: "${platform}" posts are NOT for ${brandName} — write them as ${identity!.brandName} instead. ${identity!.brandName}'s voice notes: ${identity!.voiceNotes || "(none provided — use a confident, clear, founder-built tone)"}`
        )
        .join("\n")
    : "";

  const productFacts = factsFor
    ? factsFor.map(formatProductKnowledge).filter((f): f is string => f !== null).join("\n\n") || null
    : productFactsForBrand(brandName, excludeProducts ?? []);
  // Products a Renaissance campaign is promoting right now — that campaign posts about them, so these posts don't.
  const avoidNote = avoidProducts?.length ? `Do NOT write about ${avoidProducts.join(", ")} — a separate campaign is covering ${avoidProducts.length === 1 ? "it" : "them"} right now. Write about the brand's other products or general topics instead.` : "";
  const quizCta = aiQuizCtaInstruction(brandName);

  const userPrompt = `Brand: ${brandName}
Voice notes: ${voiceNotes || "(none provided — use a confident, clear, founder-built tone)"}
${productFacts ? `Current product facts for ${brandName} (source of truth — from products.revalorllc.com):\n${productFacts}\n` : ""}Platforms to generate for: ${platforms.join(", ")}
${overrideNotes ? `${overrideNotes}\n` : ""}${topics && topics.length > 0 ? `Topics to cover (distribute posts across these): ${topics.join("; ")}\n` : ""}${quizCta ? `${quizCta}\n` : ""}${avoidNote ? `${avoidNote}\n` : ""}${focusProduct ? `Write every post about ${focusProduct} only — not the brand's other products.\n` : ""}${freeOffers?.length ? `${freeOfferInstruction(freeOffers)}\n` : ""}Generate exactly ${count} posts total, distributed across the requested platforms, as a JSON array.`;

  const message = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 400 * count,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: userPrompt }],
  });

  await logAiUsage({
    source: "social_content_generate",
    model: "claude-sonnet-4-6",
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
  });

  const block = message.content[0];
  const text = block?.type === "text" ? block.text : "";

  const parsed = extractJson<GeneratedPost[]>(text, /\[[\s\S]*\]/, "Content generation");
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("Content generation returned an empty result");
  }

  return parsed.slice(0, count).map((p) => ({
    platform: p.platform === "instagram" || p.platform === "tiktok" || p.platform === "youtube" ? p.platform : "facebook",
    hook: String(p.hook ?? "").slice(0, 80),
    caption: String(p.caption ?? ""),
    hashtags: Array.isArray(p.hashtags) ? p.hashtags.map((h) => String(h).replace(/^#/, "").toLowerCase()) : [],
    riskLevel: p.riskLevel === "low" || p.riskLevel === "high" ? p.riskLevel : "medium",
  }));
}
