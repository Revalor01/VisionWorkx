# Design — LinkedIn "AI in Practice" lesson series (personal profile)

Date: 2026-12-12 · Repo: VisionWorkx (Machine A) · Area: `/admin/social → LinkedIn`

## Intent / why
Steve wants to post a **numbered series of practical AI lessons** to his **personal**
LinkedIn profile — short posts that teach one AI technique a reader can use that day. The
goal is to build Steve as the AI/automation person worth following. These are **teaching
posts, not pitches**: first-person "here's how I do X", Revalor only as a light footer, no
product CTA, no tracked product link.

The personal profile is **manual-copy** today (automation posts only to the Revalor LLC
company page). These lessons stay manual: generate → edit → **Copy** → paste to the profile
yourself.

## Goals
- A repeatable way to generate the **next** lesson in a running series.
- **Auto-numbered** ("AI in Practice · Lesson 4") and **no repeats** — it remembers which
  techniques it has already covered and picks a new one; it can end with a one-line teaser
  for the next lesson.
- Teach-it voice, first person, concrete steps/example, a real-problem hook.
- Edit the draft, copy it, and optionally mark it posted (for your own tracking).

## Non-goals / anti-goals
- **Not** auto-posting to the personal profile (stays manual copy).
- **Not** scheduling, and **never** going through the company-page feed/Zapier pipeline — a
  personal lesson must not be postable as a Revalor LLC company post.
- **Not** a product promo; no tracked `/go` link.
- Not a multi-author or multi-brand thing — it's Steve's personal series.

## Constraints
- VisionWorkx repo (Machine A owns it) → per-instance edit exception + coordination with any
  Machine A session, branch prefix `vw/`.
- New table prefixed `vw_`, **RLS on**, migration file in `supabase/migrations` with SQL shown
  first; no prod SQL; no `DROP`/`DELETE`/renames.
- Anthropic calls only from API routes; service-role client server-side only.
- New user-facing feature ships with a `qa()` test; docs + CHANGELOG updated; run the
  release/security/docs checks before the PR.

## Approaches considered
1. **Lesson as a flavor of the existing `linkedin_posts`** — reuse the card and pipeline.
   Rejected: that pipeline pushes posts to the **company page** (feed, scheduling, attention
   alerts); a personal lesson could leak out as a company post, and fencing it out of every
   path is fragile (one miss = a public mistake).
2. **Self-contained lesson series (CHOSEN).** Own store + own simple panel, fully separate
   from the company-page machinery, copy-only. Safe (can't reach the company page) and makes
   the series first-class (numbering, no-repeat memory, teaser). Costs a bit more new code and
   a second small area in the tool.
3. **Generate-and-copy, no storage.** Simplest, but can't number lessons or avoid repeats —
   which is the whole point of a series. Rejected.

## The build (decided)
**Data** — new table `vw_linkedin_lessons` (main Supabase project):
- `id uuid pk`, `lesson_number int not null`, `topic text` (short label of what it teaches),
  `hook text`, `caption text not null`, `hashtags text[] not null default '{}'`,
  `status text not null default 'draft'` (values `draft | posted`), `posted_at timestamptz`,
  `created_at`, `updated_at`.
- **RLS on, no policies** (service-role only; same pattern as `vw_na_*`). The admin reaches it
  only through the server routes below, which check `isAdmin`.
- `lesson_number` = `max(lesson_number)+1` at generate time (single operator; a race isn't a
  concern).

**Generator** — `lib/social/linkedinLessonGenerator.ts`, its own system prompt: teach one
practical AI technique, first person, real-problem hook (<=100 chars), 3–6 short paragraphs
(problem → technique → concrete steps/example → takeaway), no product pitch, optional light
"I build AI automation at Revalor" footer, label it "AI in Practice · Lesson N" and end with a
one-line teaser for the next. Input: the next lesson number + the **topics/hooks already
covered** (so it won't repeat) + an optional operator-supplied topic. Output JSON
`{ topic, hook, caption, hashtags }`. Logged to `ai_usage_log` (source `linkedin_lesson_generate`).
- **Model: DECISION FOR STEVE** (house rule: surface cost/accuracy before setting a model).
  Recommend **claude-sonnet-4-6** (what the existing LinkedIn generator uses) — quality matters
  for teaching copy and volume is ~1/week, so cost is negligible. A cheaper Haiku is possible
  but weaker at crisp, correct explanations.

**Routes** (all admin-only, 401 otherwise):
- `POST /api/social/linkedin/lessons` — generate the next lesson (optional `{ topic }`), insert, return it.
- `GET /api/social/linkedin/lessons` — list (newest first) for the panel.
- `PATCH /api/social/linkedin/lessons/[id]` — save edits (`hook/caption/hashtags`) or set `status: "posted"`.
- `DELETE /api/social/linkedin/lessons/[id]`.
- No share-text route: lessons have no tracked link, so **Copy** is client-side (caption + hashtags).

**UI** — a new `LinkedInLessonsPanel.tsx` rendered inside the LinkedIn tab, self-fetching, clearly
labeled **"AI in Practice — your personal profile (copy & post yourself)"**, visually separate from
the company-page posts. A "Generate Lesson N" button (+ optional topic box) and a list of lesson
cards: number badge, topic, editable hook/caption/hashtags with **Save edits**, **Copy**,
**Mark as posted**, **Delete**.

**My calls (not Steve's to decide unless he objects):** status model is just `draft → posted`
(no approve/schedule — it's personal manual); Copy is client-side; the panel self-fetches; new
component rather than bloating `LinkedInTab.tsx`.

## Left to the builder
- Exact prompt wording and the number of past topics to feed back (propose ~last 15).
- Panel styling to match the house gold-brown section standard.
- Whether "Mark as posted" also hides older posted lessons or just badges them (badge; keep visible).

## Testing / rollback
- `qa()` auth-guard tests for the new routes (`visionworkx/social/linkedin-lessons-*`).
- Rollback = revert the PR; drop `vw_linkedin_lessons` (empty, isolated) if desired. Nothing else
  touches it.
