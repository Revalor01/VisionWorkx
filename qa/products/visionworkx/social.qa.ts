import { expect, qa } from "../../lib/qa";

// VisionWorkx Social (/admin/social). Black-box: the QA runner has no admin
// session, so this checks the campaign import stays admin-only.

qa(
  { id: "visionworkx/social/import-requires-admin", area: "Social", title: "Importing posts needs the admin" },
  async ({ request }) => {
    const res = await request.post("/api/social/content/import", {
      data: { brand: "Revalor LLC", posts: [{ platform: "facebook", caption: "qa", scheduledAt: "2099-01-01T10:00:00Z" }] },
    });
    expect(res.status()).toBe(401);
    expect((await request.post("/api/social/content/import?dry=1", { data: {} })).status()).toBe(401);
  },
);

qa({ id: "visionworkx/social/images-cron-requires-secret", area: "Social", title: "Automatic image job needs the cron secret" }, async ({ request }) => {
  expect((await request.get("/api/cron/social-images")).status()).toBe(401);
  const wrong = await request.get("/api/cron/social-images", { headers: { authorization: "Bearer not-the-secret" } });
  expect(wrong.status()).toBe(401);
});

qa({ id: "visionworkx/social/internal-image-requires-secret", area: "Social", title: "Internal image route needs the cron secret" }, async ({ request }) => {
  const id = "00000000-0000-4000-8000-000000000000";
  expect((await request.post(`/api/internal/social-image/${id}`)).status()).toBe(401);
  const wrong = await request.post(`/api/internal/social-image/${id}`, { headers: { authorization: "Bearer not-the-secret" } });
  expect(wrong.status()).toBe(401);
});

qa({ id: "visionworkx/social/competitor-intake-cron-requires-secret", area: "Social", title: "Competitor Watch intake cron needs the cron secret" }, async ({ request }) => {
  expect((await request.get("/api/cron/social-competitor-intake")).status()).toBe(401);
  const wrong = await request.get("/api/cron/social-competitor-intake", { headers: { authorization: "Bearer not-the-secret" } });
  expect(wrong.status()).toBe(401);
});

qa({ id: "visionworkx/social/competitor-intake-import-requires-admin", area: "Social", title: "On-demand Competitor Watch import needs the admin" }, async ({ request }) => {
  expect((await request.post("/api/cron/social-competitor-intake")).status()).toBe(401);
});

qa({ id: "visionworkx/social/linkedin-feed-requires-token", area: "Social", title: "Scheduled LinkedIn feed needs its token" }, async ({ request }) => {
  expect((await request.get("/api/social/linkedin/feed")).status()).toBe(404);
  expect((await request.get("/api/social/linkedin/feed?token=not-the-token")).status()).toBe(404);
});

qa({ id: "visionworkx/social/linkedin-schedule-requires-admin", area: "Social", title: "Scheduling a LinkedIn post needs the admin" }, async ({ request }) => {
  const id = "00000000-0000-4000-8000-000000000000";
  const res = await request.patch(`/api/social/linkedin/${id}`, { data: { scheduledAt: new Date(Date.now() + 864e5).toISOString() } });
  expect(res.status()).toBe(401);
});

qa({ id: "visionworkx/social/linkedin-image-requires-admin", area: "Social", title: "LinkedIn post images need the admin" }, async ({ request }) => {
  const id = "00000000-0000-4000-8000-000000000000";
  expect((await request.post(`/api/social/linkedin/${id}/image-upload-url`, { data: { contentType: "image/png", size: 1000 } })).status()).toBe(401);
  expect((await request.get(`/api/social/linkedin/${id}/image-url`)).status()).toBe(401);
});

qa({ id: "visionworkx/social/linkedin-automation-requires-admin", area: "Social", title: "LinkedIn automation controls need the admin" }, async ({ request }) => {
  expect((await request.get("/api/social/linkedin/automation")).status()).toBe(401);
  expect((await request.put("/api/social/linkedin/automation", { data: { enabled: false } })).status()).toBe(401);
});

qa({ id: "visionworkx/social/linkedin-generate-requires-admin", area: "Social", title: "Generating a LinkedIn post (with a brief) needs the admin" }, async ({ request }) => {
  const res = await request.post("/api/social/linkedin", {
    data: { product: "proactive", postType: "story", brief: { goal: "sign up and start using it", angle: "qa angle", audience: "founders", hasVideo: true } },
  });
  expect(res.status()).toBe(401);
});

qa({ id: "visionworkx/social/linkedin-share-text-requires-admin", area: "Social", title: "Copy text with the tracked product link needs the admin" }, async ({ request }) => {
  const id = "00000000-0000-4000-8000-000000000000";
  expect((await request.get(`/api/social/linkedin/${id}/share-text`)).status()).toBe(401);
});

qa({ id: "visionworkx/social/linkedin-lessons-requires-admin", area: "Social", title: "Listing or generating AI-in-Practice lessons needs the admin" }, async ({ request }) => {
  expect((await request.get("/api/social/linkedin/lessons")).status()).toBe(401);
  expect((await request.post("/api/social/linkedin/lessons", { data: { topic: "qa" } })).status()).toBe(401);
});

qa({ id: "visionworkx/social/linkedin-lesson-edit-requires-admin", area: "Social", title: "Editing or deleting an AI-in-Practice lesson needs the admin" }, async ({ request }) => {
  const id = "00000000-0000-4000-8000-000000000000";
  expect((await request.patch(`/api/social/linkedin/lessons/${id}`, { data: { status: "posted" } })).status()).toBe(401);
  expect((await request.delete(`/api/social/linkedin/lessons/${id}`)).status()).toBe(401);
});

qa({ id: "visionworkx/social/month-plan-requires-admin", area: "Social", title: "Saving a monthly plan needs the admin" }, async ({ request }) => {
  const res = await request.put("/api/social/plan", { data: { month: "2099-01", config: { products: ["visionworkx"], platforms: ["facebook"] } } });
  expect(res.status()).toBe(401);
});

qa({ id: "visionworkx/social/month-plan-build-requires-admin", area: "Social", title: "Writing a plan's week needs the admin" }, async ({ request }) => {
  const id = "00000000-0000-4000-8000-000000000000";
  const res = await request.post(`/api/social/plan/${id}/build`, { data: { week: 0 } });
  expect(res.status()).toBe(401);
});

qa({ id: "visionworkx/social/studio-series-requires-admin", area: "Social", title: "Starting a 2-part video series needs the admin" }, async ({ request }) => {
  const res = await request.post("/api/social/video-assets/studio-generate", {
    data: { brandId: "00000000-0000-4000-8000-000000000000", product: "visionworkx", prompt: "qa", series: true },
  });
  expect(res.status()).toBe(401);
});

qa({ id: "visionworkx/social/month-plan-approve-requires-admin", area: "Social", title: "Approving or pulling back a monthly plan needs the admin" }, async ({ request }) => {
  const id = "00000000-0000-4000-8000-000000000000";
  expect((await request.post(`/api/social/plan/${id}/approve`)).status()).toBe(401);
  expect((await request.post(`/api/social/plan/${id}/pull-back`)).status()).toBe(401);
});

qa({ id: "visionworkx/social/reschedule-requires-admin", area: "Social", title: "Moving a post to another day needs the admin" }, async ({ request }) => {
  const id = "00000000-0000-4000-8000-000000000000";
  const res = await request.post(`/api/social/content/${id}/reschedule`, { data: { scheduledAt: new Date(Date.now() + 864e5).toISOString() } });
  expect(res.status()).toBe(401);
});

qa({ id: "visionworkx/social/draft-cleanup-requires-admin", area: "Social", title: "Listing or deleting old drafts needs the admin" }, async ({ request }) => {
  expect((await request.get("/api/social/drafts/cleanup")).status()).toBe(401);
  const res = await request.post("/api/social/drafts/cleanup", { data: { ids: ["00000000-0000-4000-8000-000000000000"] } });
  expect(res.status()).toBe(401);
});

qa({ id: "visionworkx/social/linkedin-video-requires-admin", area: "Social", title: "Generating a LinkedIn post's video needs the admin" }, async ({ request }) => {
  const id = "00000000-0000-4000-8000-000000000000";
  expect((await request.post(`/api/social/linkedin/${id}/generate-video`)).status()).toBe(401);
});

qa({ id: "visionworkx/social/studio-long-prompt-requires-admin", area: "Social", title: "An over-long Studio prompt is still refused without the admin" }, async ({ request }) => {
  const res = await request.post("/api/social/video-assets/studio-generate", {
    data: { brandId: "00000000-0000-4000-8000-000000000000", product: "revalor_hub", prompt: "qa ".repeat(1200), durationSeconds: 5 },
  });
  expect(res.status()).toBe(401);
});
