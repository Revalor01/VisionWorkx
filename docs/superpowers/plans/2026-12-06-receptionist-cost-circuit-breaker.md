# Receptionist AI Cost Circuit-Breaker + 75% Warning — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an internal, operator-facing dollar circuit-breaker on per-workspace receptionist chat spend (alert at 75% of ceiling, pause at 40% of plan price), and move the client usage warning from 80% to 75%.

**Architecture:** Pure gate/ceiling helpers in `lib/modules/plans.ts`; a per-workspace month-to-date chat-cost sum and alert plumbing in `lib/modules/usage.ts`; enforcement at new-conversation start in `app/api/m/[moduleId]/chat/route.ts`, layered on top of the unchanged count gate and per-conversation $0.15 cap. No schema or env-required changes (all columns exist; ops email falls back to an existing address).

**Tech Stack:** Next.js 16 App Router (Node runtime), TypeScript, Supabase (modules project, service-role), Vitest, Resend (existing).

**Spec:** `docs/superpowers/specs/2026-12-06-receptionist-cost-circuit-breaker-design.md`

## Global Constraints

- Branch prefix `vw/`; PR only; never push `main`; no production deploy.
- Never alter the shared `ai_usage_log` table; per-workspace chat cost comes only from `vw_receptionist_conversations.cost_usd` (`channel = "chat"`).
- `COST_CEILING_FRACTION = 0.40` of `PLAN_PRICE[plan].monthly`; `COST_ALERT_FRACTION = 0.75` of the ceiling.
- Ceiling basis per billing status: `trialing` and `comped` use the plan's `monthly` list price; annual uses the `monthly` list price too. The basis is **never 0** (a $0 basis would pause everything).
- Client warning threshold moves 80% → 75% (replace, not add): one warning email per kind per month, plus the 100% notice and 150% pause unchanged.
- Operator alert is **not** an Odin post (no machine key in the serverless route): it is a deduped `vw_usage_alerts` row plus an email to the ops address (`OPERATOR_ALERT_EMAIL`, falling back to the existing `info@revalorllc.com`). An Odin sweep, if wanted later, is a separate cron — out of scope here.
- TDD, DRY, YAGNI, frequent commits. Run the existing receptionist suite green before the final commit.

## Review Focus

- **$0 / unknown plan price (trial, comped, missing plan):** ceiling must fall back to the plan's monthly list price and never be 0 — Task 1 tests.
- **Null `cost_usd` rows** in `vw_receptionist_conversations`: the month-to-date sum must treat null as 0, not NaN — Task 2 tests.
- **No conversations yet this month:** the sum returns 0 and the gate allows — Task 2 tests.
- **Exactly at the pause ceiling vs just under:** `gateChatCost` allows below the ceiling and blocks at/above it; the 75% alert fires once crossing the alert fraction, not below — Task 1 tests.
- **Cost pause looks like a count pause to the visitor:** the route returns the same `paused`/limit response shape, not a new error — Task 3 tests.

---

### Task 1: Ceiling + gate helpers and the 75% threshold (`lib/modules/plans.ts`)

**Files:**
- Modify: `lib/modules/plans.ts`
- Test: `lib/modules/plans.test.ts`

**Interfaces:**
- Consumes: `PLAN_PRICE`, `ModulePlan`, `limitsFor`, existing `gateSubmission`/`gateChat`/`voiceAlert`.
- Produces:
  - `COST_CEILING_FRACTION = 0.40`, `COST_ALERT_FRACTION = 0.75` (exported consts).
  - `chatCostCeilingUsd(plan: string | null | undefined): number` — `PLAN_PRICE[resolvedPlan].monthly * COST_CEILING_FRACTION`; `resolvedPlan` via the same fallback as `limitsFor` (unknown → `starter`), so the basis is never 0. (Billing status doesn't enter: trial, comped, annual and active all bill the ceiling off the plan's monthly list price, and `billingAllowsService` has already decided whether chat runs at all.)
  - `type ChatCostGate = { allow: true; alert: null | "chat_cost_75" } | { allow: false; alert: "chat_cost_100" }`.
  - `gateChatCost(costBeforeUsd: number, ceilingUsd: number): ChatCostGate` — block when `costBeforeUsd >= ceilingUsd` (`chat_cost_100`); else alert `chat_cost_75` when `costBeforeUsd >= ceilingUsd * COST_ALERT_FRACTION`; else `null`.
  - Renamed warning alert kinds: `submissions_75`/`chats_75`/`voice_75` (were `*_80`).

- [ ] **Step 1: Write failing tests** in `plans.test.ts`:
  - `chatCostCeilingUsd("pro")` → `299 * 0.4`; `("starter")` → `49 * 0.4`; `(null)` → `49 * 0.4` (unknown → starter, never 0); `("growth")` → `129 * 0.4`.
  - `gateChatCost(0, 19.6)` → `{allow:true, alert:null}`; `gateChatCost(14.7, 19.6)` → `{allow:true, alert:"chat_cost_75"}`; `gateChatCost(19.6, 19.6)` → `{allow:false, alert:"chat_cost_100"}`; just under (`19.59`) → allow.
  - Update existing warning-boundary tests: `gateSubmission(374, 500)` → `{allow:true, alert:"submissions_75"}` (75% of 500 = 375, so countBefore 374 → after 375), and confirm the `_100`/`_150` cases still hold; same shape for `gateChat`.
- [ ] **Step 2: Run** `npx vitest run lib/modules/plans.test.ts` — expect FAIL (new symbols undefined / renamed kinds).
- [ ] **Step 3: Implement** the consts, `chatCostCeilingUsd`, `ChatCostGate`, `gateChatCost` in `plans.ts`; change the `0.8` factor to `0.75` in `gateSubmission` and `voiceAlert`; rename `*_80` → `*_75` in the `gateSubmission`/`gateChat`/`voiceAlert` return unions and bodies.
- [ ] **Step 4: Run** `npx vitest run lib/modules/plans.test.ts` — expect PASS.
- [ ] **Step 5: Commit** `plans.ts` + `plans.test.ts`.

---

### Task 2: Month-to-date chat cost + alert copy (`lib/modules/usage.ts`)

**Files:**
- Modify: `lib/modules/usage.ts`
- Test: `lib/modules/usage.test.ts` (create if absent; otherwise add to the nearest existing usage test)

**Interfaces:**
- Consumes: `modulesServiceClient`/`modulesServiceClient`-equivalent used by `submissionsThisMonth`, `currentPeriod`, the alert-copy map, `sendUsageAlert`.
- Produces:
  - `chatCostThisMonth(workspaceId: string): Promise<number>` — sum of `vw_receptionist_conversations.cost_usd` where `workspace_id = workspaceId`, `channel = "chat"`, created within `currentPeriod()`; `null` costs counted as 0; returns 0 when none.
  - Alert-copy entries for `chat_cost_75` and `chat_cost_100` (operator-oriented wording; subject/body naming the workspace and that chat is paused / nearing the cost ceiling — no dollar figure shown to clients, operator copy may state it).
  - Rename the `submissions_80`/`chats_80`/`voice_80` copy entries to `*_75` and reword "80%" → "75%".
  - `sendOperatorAlert(ws, kind): Promise<void>` — emails `process.env.OPERATOR_ALERT_EMAIL ?? "info@revalorllc.com"`, deduped via the existing `vw_usage_alerts` insert (so it sends once per kind per period), mirroring `sendUsageAlert`.

- [ ] **Step 1: Write failing test(s):** `chatCostThisMonth` sums only `channel="chat"` rows in-period and treats `null` cost as 0 (stub the Supabase client the way existing usage tests do, or assert the query shape). If `usage.ts` has no unit-testable seam, extract the sum math into a pure helper `sumCostUsd(rows: {cost_usd: number|null}[]): number` and unit-test that.
- [ ] **Step 2: Run** the test — expect FAIL.
- [ ] **Step 3: Implement** `chatCostThisMonth`, the alert-copy additions/renames, and `sendOperatorAlert`.
- [ ] **Step 4: Run** the test — expect PASS.
- [ ] **Step 5: Commit** `usage.ts` (+ test).

---

### Task 3: Enforce at new-conversation start + notify (`app/api/m/[moduleId]/chat/route.ts`) + docs

**Files:**
- Modify: `app/api/m/[moduleId]/chat/route.ts`
- Modify: `docs/receptionist.md` (Cost section)
- Test: the existing receptionist route/loop test file, or a focused test on any extracted helper

**Interfaces:**
- Consumes: `chatCostThisMonth` (Task 2), `chatCostCeilingUsd`/`gateChatCost` (Task 1), `sendOperatorAlert` (Task 2), existing `gateChat`, `sendUsageAlert`, `usageThisMonth`, `after`.
- Produces: no new exports; behavior only.

- [ ] **Step 1: Write a failing test** proving a workspace whose month-to-date chat cost ≥ its ceiling gets the same `paused` response the count cap returns (`code: "paused"`, 503) and **no** new `vw_receptionist_conversations` row is inserted. Use the existing route test harness/mocks; if the route isn't unit-testable, extract the new-conversation gate into a pure function `decideNewChat({ costBefore, ceiling, chatCountBefore, included })` returning the action (`allow` | `paused` | alert kinds) and test that.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement** in the new-conversation branch, beside the existing `gateChat`: fetch `chatCostThisMonth(mod.workspaceId)`, compute `chatCostCeilingUsd(mod.plan, billingStatus)`, call `gateChatCost` (ceiling via `chatCostCeilingUsd(mod.plan)`). On `allow:false` → return the existing `paused` 503 response **and** `after(() => sendOperatorAlert(alertWs, "chat_cost_100"))` **and** the existing owner upgrade nudge (the `chats_150`-style `sendUsageAlert`). On `alert:"chat_cost_75"` → `after(() => sendOperatorAlert(alertWs, "chat_cost_75"))` and continue. Leave the per-conversation `$0.15` cap and count gate unchanged.
- [ ] **Step 4: Run** the test + the full receptionist suite (`npx vitest run lib/receptionist app/api/m`) — expect PASS.
- [ ] **Step 5: Update** `docs/receptionist.md` Cost section: describe the chat-cost circuit-breaker (alert 75% of ceiling → pause at 40% of plan price), the 75% client warning, and that the operator alert is an email + `vw_usage_alerts` row (not Odin).
- [ ] **Step 6: Commit** route + docs.

---

### Task 4: QA coverage (`qa/products/visionworkx/receptionist.qa.ts`)

**Files:**
- Modify: `qa/products/visionworkx/receptionist.qa.ts`

**Interfaces:**
- Consumes: `qaWorkspace` fixture, the modules admin client, the public chat endpoint helpers already used in this file.

- [ ] **Step 1: Add a `qa()` test** (`id: "visionworkx/receptionist/cost-breaker"`): seed a `qaWorkspace` with pre-inserted `vw_receptionist_conversations` rows whose summed `cost_usd` exceeds the plan ceiling for the period, then hit the public chat endpoint and assert the `paused` response (visitor sees the fallback, no new conversation created). Mark `onDemand: true` only if it would send real email; otherwise leave nightly.
- [ ] **Step 2: Run** it locally if the QA harness allows, or verify it is picked up at `/admin/qa`.
- [ ] **Step 3: Commit.**

---

## Final verification (before PR)
- `npx vitest run lib/modules lib/receptionist app/api/m` — all green.
- `npx eslint` on every changed file — clean.
- `npm run build` — ✓.
- Open the PR (release-checker + security-reviewer first; no migration-reviewer — no SQL). Note env var `OPERATOR_ALERT_EMAIL` (optional; falls back to `info@revalorllc.com`).
