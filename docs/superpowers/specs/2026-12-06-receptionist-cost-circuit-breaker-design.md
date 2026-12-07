# Design: AI cost circuit-breaker + 75% usage warning

**Date:** 2026-12-06 · **Repo:** VisionWorkx (Machine A) · **Status:** awaiting approval

## Intent / why

Each VisionWorkx plan includes a **count** allowance of AI receptionist chats
(Starter 300 / Growth 1,500 / Pro 5,000 per month). Revalor pays Claude for
those chats on one shared API key and recovers the cost in the plan price. The
count allowances were sized to stay profitable, but nothing today gates AI usage
against the **dollar** value of the plan. If the per-chat cost ever rises (a
pricier model, a longer-conversation pattern, an abuse spike), a workspace's AI
spend could eat an unacceptable share of its plan revenue before anyone notices.

This adds an **internal, cost-based circuit-breaker**: when a workspace's
monthly receptionist-chat spend reaches a set fraction of its plan price, alert
the operator; if it keeps climbing, pause the receptionist. It also brings the
**client-facing usage warning forward to 75%** (from 80%).

The owner-decided parameters: **counts stay client-facing**, the breaker
**alerts then pauses**, and the pause ceiling is **40% of the plan's monthly
price**.

## Goals

- Guarantee receptionist-chat AI cost can never exceed ~40% of a workspace's
  monthly plan price, regardless of model or usage pattern.
- Give the operator an early internal heads-up (before the pause) when a
  workspace's chat cost is trending high.
- Keep the **client** experience count-based and dollar-free: clients never see
  a dollar budget; a cost-triggered pause looks the same to them as hitting the
  chat count cap.
- Move the first client usage warning from 80% → 75% across chats, submissions,
  and voice.

## Non-goals / anti-goals

- **Not** a client-facing dollar budget. Exposing "$X of AI left" is worse UX
  than "300 chats"; rejected deliberately.
- **Not** metered/overage billing. No charge is ever raised from this; the
  breaker only alerts and pauses.
- **Not** a cross-feature total-AI-cost meter. `ai_usage_log` (the shared table
  revalor-admin also reads) has **no `workspace_id`**, so per-workspace cost is
  not attributable there. Drafts ("Draft my receptionist" / "Test it",
  `receptionist_setup`) are owner-initiated and already count-capped
  (`aiDraftsPerMonth`), and voice minutes are already a hard cap with their own
  real-cost gate. The only variable, visitor-driven, per-workspace-attributable
  AI spend is **chat**, so the breaker scopes to chat. (Attributing draft cost
  per workspace would mean altering the shared `ai_usage_log` schema — out of
  scope and discouraged by CLAUDE.md.)
- No change to plan prices or included counts.

## Constraints

- Branch `vw/`, PR only, never push `main`, no production deploy (CLAUDE.md).
- `ai_usage_log` is shared — do not alter it.
- Per-workspace chat cost comes from `vw_receptionist_conversations.cost_usd`
  (columns already present: `workspace_id`, `channel`, `cost_usd`), summed for
  the current billing period.
- Reuse the existing once-per-kind-per-month alert dedupe
  (`vw_usage_alerts(workspace_id, period, kind)`).
- Enforcement lives where chats are already gated:
  `app/api/m/[moduleId]/chat/route.ts` (which already checks the per-conversation
  `$0.15` cap and the chat **count** gate).

## Approaches considered

1. **Client-facing dollar budget** — replace/augment counts with "$X of AI per
   month" shown to the owner. *Rejected:* opaque, feels stingy, and couples the
   client UI to internal cost.
2. **Total-AI-cost meter per workspace** — sum all AI sources (chat + drafts +
   voice) against the plan price. *Rejected for now:* not attributable without
   altering the shared `ai_usage_log`; most of that spend is already gated by
   counts/voice caps.
3. **Chat-cost circuit-breaker (chosen)** — internal, operator-facing dollar
   guardrail on the one variable spend (chat), layered on top of the unchanged
   client-facing counts. Simple, uses data that already exists, invisible to
   clients unless it trips.

## The design

### Cost basis per plan

Monthly plan price from `PLAN_PRICE[plan].monthly`. Ceiling =
`PLAN_PRICE[plan].monthly * COST_CEILING_FRACTION`, with
`COST_CEILING_FRACTION = 0.40`.

| Plan | Monthly price | 40% ceiling | 75%-of-ceiling alert |
| ---- | ---- | ---- | ---- |
| Starter | $49 | $19.60 | $14.70 |
| Growth | $129 | $51.60 | $38.70 |
| Pro | $299 | $119.60 | $89.70 |

For context, on Haiku 5.5 (~sub-cent/chat) a full Starter allowance of 300 chats
costs only a few dollars, so the breaker should essentially never trip — it is a
safety net, not an everyday limit.

**Billing-status edge cases:**
- `trialing`: use the trialing plan's `monthly` price as the basis (a trial gets
  the same AI headroom as a paying customer on that plan). Never a $0 basis.
- `comped`: use the plan's list `monthly` price.
- Annual subscribers: basis is `annual / 12` is **not** used; use the plan's
  `monthly` list price for a single, predictable ceiling. *(Open call — see
  "builder's calls".)*

### Two thresholds (alert then pause)

Harmonized with the 75% warning theme:
- **Alert the operator** when month-to-date chat cost first reaches **75% of the
  ceiling** (= 30% of plan price). Internal signal; the receptionist keeps
  running.
- **Pause** the receptionist when chat cost reaches **100% of the ceiling** (=
  40% of plan price).

### What each party sees when it pauses

- **Visitor:** the existing graceful fallback already used for the chat count
  pause — a short "please leave a message / contact the business directly" reply.
  No dollar figures, no change to the visitor UI.
- **Owner (client):** the same upgrade nudge pattern as a count pause (reuse the
  `chats_150`-style owner email), so the dollar trigger stays internal. *(Open
  call: send the owner nudge on a cost pause, or keep cost pauses operator-only?
  Recommend: send the owner the generic "chat paused — upgrade" nudge, since the
  effect on them is identical to a count pause.)*
- **Operator (Revalor):** a distinct internal alert at both the 75%-of-ceiling
  warning and the pause, because a cost-triggered event is worth watching.
  Delivery: reuse `sendUsageAlert` to the workspace alert email **plus** an Odin
  `incident`/`cost` note so it lands in ops. *(Open call on operator channel —
  see builder's calls.)*

### Code touch-points

- **`lib/modules/plans.ts`**
  - `COST_CEILING_FRACTION = 0.40`, `COST_ALERT_FRACTION = 0.75` (of ceiling).
  - `chatCostCeilingUsd(plan, billingStatus): number`.
  - `gateChatCost(costBeforeUsd, ceilingUsd): { allow: boolean; alert: null | "chat_cost_75" | "chat_cost_100" }` — mirrors `gateChat`'s shape.
- **`lib/modules/usage.ts`**
  - `chatCostThisMonth(workspaceId): Promise<number>` — sum
    `vw_receptionist_conversations.cost_usd` where `channel = "chat"` for the
    current period (`currentPeriod()`), mirroring `submissionsThisMonth`.
  - New alert copy entries for `chat_cost_75` (operator-oriented) and
    `chat_cost_100`.
- **`app/api/m/[moduleId]/chat/route.ts`**
  - Before starting a **new** conversation (next to the existing `gateChat`
    count check), compute `chatCostThisMonth` and `gateChatCost`. On
    `allow: false` → return the same `paused` response the count cap returns. On
    the `chat_cost_75` alert → fire the operator alert (deduped).
  - Keep the existing per-conversation `$0.15` cap and count gate unchanged; the
    cost breaker is an additional guard.
- **75% client warning:** in `plans.ts`, change the first warning threshold from
  `0.8` → `0.75` in `gateSubmission` (which `gateChat` reuses) and the voice
  `voiceAlert`; rename the `*_80` alert kinds to `*_75` (and their copy in
  `usage.ts`), update `plans.test.ts` boundaries. *(Open call: lower 80%→75%, or
  add 75% as an extra threshold on top of 80%? Recommend lower, to avoid a third
  email.)*

### Tests (TDD)

- `plans.test.ts`: `gateChatCost` boundaries (below alert / at 75% / at 100%),
  `chatCostCeilingUsd` per plan incl. `trialing`/`comped`, and the 75% warning
  boundary changes.
- `usage` / route-level: a workspace over the ceiling gets the `paused` response
  and no new conversation row; an operator alert is recorded once per period.
- Reuse existing receptionist route test patterns.

## What's left to the builder's calls

1. **Annual basis:** monthly list price vs `annual/12`. Recommend monthly list
   price (predictable, slightly more generous).
2. **Owner notification on a cost pause:** send the generic upgrade nudge
   (recommended) vs keep cost pauses operator-only.
3. **Operator alert channel:** workspace alert email reuse vs a dedicated
   operator address vs Odin note. Recommend Odin `cost` note + existing email.
4. **75% warning:** replace 80% (recommended) vs add alongside it.
5. **Enforcement granularity:** gate only at new-conversation start
   (recommended; cheap, matches the count gate) vs also mid-conversation.

## Rollout / rollback

- Additive; no schema change (all columns exist). Rollback = revert the PR.
- No env or migration changes. QA: extend `receptionist.qa.ts` to cover a
  cost-paused workspace via a seeded `qaWorkspace` with pre-inserted
  high-`cost_usd` conversations.
