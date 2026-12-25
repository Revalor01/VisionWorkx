import { NextRequest, NextResponse, after } from "next/server";
import { createServerClient, createServiceClient } from "@/lib/supabase";
import { isAdmin } from "@/lib/social/authGuard";
import { MAX_STUDIO_PROMPT_CHARS, generateStudioVideo } from "@/lib/social/videoGenerator";
import { appendBrandOutro } from "@/lib/social/videoOutro";
import type { SocialVideoProduct } from "@/lib/database.types";
import { PRODUCT_KNOWLEDGE } from "@/lib/social/productKnowledge";
import { SERIES_PART_SECONDS, SERIES_USD, partLabel, splitSeriesPrompts } from "@/lib/social/videoSeries";
import { MONTHLY_BUDGET_USD, withinBudget } from "@/lib/social/mediaCost";
import { getMediaGenerationSpend } from "@/lib/social/gatewaySpend";

export const runtime = "nodejs";
export const maxDuration = 300;

const BUCKET = "social-video-assets";
// Every key in videoOutro.ts's BRAND_LOGOS — every identity in the product
// matrix now has a logo file to build an outro card from.
const OUTRO_APPS = [
  "VisionWorkx", "Revalor Kids", "Revalor Wellness", "Revalor LLC",
  "Chorebit", "FeelFlow", "MindBit", "Sanctum", "Proactive", "Revalor Consulting", "Revalor Hub",
];
// The real brand/product matrix: Revalor Business (brand) -> visionworkx,
// proactive, revalor_consulting; Revalor Kids (brand) -> chorebit,
// feelflow, mindbit; Revalor Wellness (brand) -> sanctum. "revalor" is a
// company-wide/no-specific-product option, same pattern as
// linkedin_posts.product.
const PRODUCTS: SocialVideoProduct[] = [
  "visionworkx", "proactive", "revalor_consulting", "revalor_hub", "chorebit", "feelflow", "mindbit", "sanctum", "revalor",
];
const MIN_DURATION = 3;
const MAX_DURATION = 15;

// Media Studio's own generation route — mirrors
// app/api/social/content/[id]/generate-video/route.ts's background-job
// shape (create the row, respond immediately, finish in after()), but the
// prompt and length come directly from the admin instead of being derived
// from a post's caption, and the resulting row is tagged origin: "studio"
// so it's identifiable to any other social process (and still shows up in
// the same "Video asset" pickers on the Content/LinkedIn tabs, since it's
// the same table).
export async function POST(req: NextRequest) {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!isAdmin(user)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const brandId: string | undefined = body?.brandId;
  const prompt: string | undefined = body?.prompt?.trim();
  const series: boolean = body?.series === true;
  // A series is always two 15-second parts, whatever length was sent.
  const durationSeconds: number | undefined = series ? SERIES_PART_SECONDS : body?.durationSeconds;
  const outroApp: string = body?.outroApp || "none";
  const product: string | undefined = body?.product;

  if (!brandId) return NextResponse.json({ error: "brandId is required" }, { status: 400 });
  if (!prompt) return NextResponse.json({ error: "prompt is required" }, { status: 400 });
  // Say so now rather than minutes later as a failed video. (A series is rewritten into two shorter prompts.)
  if (!series && prompt.length > MAX_STUDIO_PROMPT_CHARS) {
    return NextResponse.json({ error: `That prompt is ${prompt.length.toLocaleString("en-US")} characters. The video generator allows up to ${MAX_STUDIO_PROMPT_CHARS.toLocaleString("en-US")}, so shorten it and try again.` }, { status: 400 });
  }
  if (
    typeof durationSeconds !== "number" ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds < MIN_DURATION ||
    durationSeconds > MAX_DURATION
  ) {
    return NextResponse.json({ error: `durationSeconds must be between ${MIN_DURATION} and ${MAX_DURATION}` }, { status: 400 });
  }
  if (outroApp !== "none" && !OUTRO_APPS.includes(outroApp)) {
    return NextResponse.json({ error: `outroApp must be one of: none, ${OUTRO_APPS.join(", ")}` }, { status: 400 });
  }
  if (!product || !(PRODUCTS as string[]).includes(product)) {
    return NextResponse.json({ error: `product must be one of: ${PRODUCTS.join(", ")}` }, { status: 400 });
  }
  const validatedProduct = product as SocialVideoProduct;

  const service = createServiceClient();
  const { data: brand } = await service.from("social_brands").select("id").eq("id", brandId).maybeSingle();
  if (!brand) return NextResponse.json({ error: "Brand not found" }, { status: 404 });

  const finish = (assetId: string, path: string, videoPrompt: string, seconds: number, outro: string) =>
    after(async () => {
      try {
        const video = await generateStudioVideo({ prompt: videoPrompt, durationSeconds: seconds });

        const bytes = outro === "none" ? Buffer.from(video.bytes) : await appendBrandOutro(Buffer.from(video.bytes), outro);

        const { error: uploadError } = await service.storage
          .from(BUCKET)
          .upload(path, bytes, { contentType: video.mediaType || "video/mp4", upsert: true });
        if (uploadError) throw new Error(uploadError.message);

        await service
          .from("social_video_assets")
          .update({ status: "ready", final_path: path, updated_at: new Date().toISOString() })
          .eq("id", assetId);
      } catch (err) {
        await service
          .from("social_video_assets")
          .update({ status: "failed", notes: `Generation failed: ${(err as Error).message}`, updated_at: new Date().toISOString() })
          .eq("id", assetId);
      }
    });

  if (series) {
    // Two 15-second parts, ~$10 together. Check the monthly media cap before starting either one;
    // if spend can't be read, stop rather than spend blind (same rule as batch generation).
    let monthToDate: number | null = null;
    try {
      monthToDate = (await getMediaGenerationSpend(30)).totalCost;
    } catch (err) {
      console.error("[studio-generate series] spend lookup failed:", err);
    }
    if (monthToDate === null) return NextResponse.json({ error: "Couldn't read this month's video spend, so the series wasn't started. Try again in a minute." }, { status: 503 });
    if (!withinBudget(monthToDate, SERIES_USD)) {
      return NextResponse.json({ error: `A 2-part series costs about $${SERIES_USD.toFixed(2)} and would go over the $${MONTHLY_BUDGET_USD.toFixed(0)} monthly video cap (already spent $${monthToDate.toFixed(2)}).` }, { status: 402 });
    }

    let prompts: { part1: string; part2: string };
    try {
      prompts = await splitSeriesPrompts({ idea: prompt, productName: PRODUCT_KNOWLEDGE[validatedProduct]?.name ?? "Revalor" });
    } catch (err) {
      return NextResponse.json({ error: (err as Error).message }, { status: 400 });
    }

    const seriesId = crypto.randomUUID();
    const rows = ([1, 2] as const).map((part) => {
      const id = crypto.randomUUID();
      return { part, id, path: `${brandId}/studio/${id}.mp4`, prompt: part === 1 ? prompts.part1 : prompts.part2 };
    });
    const { data: inserted, error: seriesError } = await service
      .from("social_video_assets")
      .insert(
        rows.map((r) => ({
          id: r.id,
          brand_id: brandId,
          raw_path: r.path,
          status: "generating" as const,
          notes: `Media Studio (Kling v3.0) — ${SERIES_PART_SECONDS}s · ${partLabel(r.part)}`,
          origin: "studio" as const,
          studio_prompt: r.prompt,
          studio_duration_seconds: SERIES_PART_SECONDS,
          studio_outro_app: r.part === 2 ? outroApp : "none", // the end card goes on Part 2 only
          studio_product: validatedProduct,
          series_id: seriesId,
          series_part: r.part,
        })),
      )
      .select("*");
    if (seriesError || !inserted) return NextResponse.json({ error: seriesError?.message ?? "Couldn't start the series." }, { status: 500 });

    for (const r of rows) finish(r.id, r.path, r.prompt, SERIES_PART_SECONDS, r.part === 2 ? outroApp : "none");
    return NextResponse.json({ ok: true, assets: inserted.sort((a, b) => (a.series_part ?? 0) - (b.series_part ?? 0)) }, { status: 202 });
  }

  const assetId = crypto.randomUUID();
  const path = `${brandId}/studio/${assetId}.mp4`;

  const { data: asset, error: insertError } = await service
    .from("social_video_assets")
    .insert({
      id: assetId,
      brand_id: brandId,
      raw_path: path,
      status: "generating",
      notes: `Media Studio (Kling v3.0) — ${durationSeconds}s`,
      origin: "studio",
      studio_prompt: prompt,
      studio_duration_seconds: durationSeconds,
      studio_outro_app: outroApp,
      studio_product: validatedProduct,
    })
    .select("*")
    .single();
  if (insertError) return NextResponse.json({ error: insertError.message }, { status: 500 });

  finish(assetId, path, prompt, durationSeconds, outroApp);

  return NextResponse.json({ ok: true, asset }, { status: 202 });
}
