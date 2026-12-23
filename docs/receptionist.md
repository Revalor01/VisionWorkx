# AI receptionist (modules)

A module type (`receptionist`) that puts a chat assistant on a client's website.
It answers questions from facts the owner wrote, books appointments through the
owner's booking module, and takes messages. Data lives in the **modules**
Supabase project, like every other module.

## Where things are

| What | Where |
| --- | --- |
| Config (facts, lead fields) | `lib/receptionist/config.ts` |
| System prompt and guardrails | `lib/receptionist/prompt.ts` |
| Tools (availability, booking, message) | `lib/receptionist/tools.ts` |
| One chat turn (Claude loop) | `lib/receptionist/chat.ts` |
| Saving a lead as a submission | `lib/receptionist/lead.ts` |
| Server wiring, usage counter | `lib/receptionist/server.ts`, `owner.ts` |
| Plain English to draft | `lib/receptionist/draft.ts` (via `POST /api/workspace/[slug]/modules/draft`, `kind: "receptionist"`) |
| Public chat API | `POST /api/m/[moduleId]/chat` |
| Owner "Test it" | `POST /api/workspace/[slug]/receptionist/test` |
| Transcript for a lead | `GET /api/workspace/[slug]/receptionist/transcript?submission=<id>` |
| UI | `components/modules/ReceptionistEditor.tsx` (owner), `ChatWidget.tsx` (visitor) |
| Embed | `public/embed.js`, `data-widget="chat"` |
| Migrations (modules project) | `supabase-modules/migrations/20261010000011_vw_receptionist.sql`, `20261010000012_vw_receptionist_calls_grants.sql` |

## Owner setup

1. **Describe**: at `/workspace/<slug>/modules/new?type=receptionist` the owner
   describes the business (up to 2,000 characters). Claude Haiku 5.5 drafts the
   chat title and intro, greeting, about, services and prices, hours, location,
   FAQ, tone (friendly / professional / casual) and the follow-up promise. It uses
   only what the owner wrote and leaves the rest blank. Drafts share the forms'
   limits: the plan's monthly AI drafts and 20 per hour per workspace.
2. **Edit facts**: the owner checks every field, and can link a booking module
   from the same workspace ("Book appointments with"). The "about" field needs at
   least a sentence or two before it can be saved.
3. **Test it**: the owner chats with the *unsaved* setup. Nothing is stored:
   bookings and messages are simulated, and availability is real but read-only.
   Limited to 60 test turns per hour per workspace.
4. **Save & publish**: the module goes live. The chat only loads on the
   workspace's own domains, so a website must be added in Settings first.
5. **Snippet**: copy it from the Modules & install page. It's the usual
   `<script data-module=...>` tag with `data-widget="chat"`. Pasted once, site-wide,
   it adds a chat button at the bottom right (full screen on phones).

   The button also shows a one-time **teaser** ("👋 Questions? Chat with us")
   a few seconds after load, so visitors notice it; dismissing it or opening the
   chat hides it for that session. Override the copy with `data-teaser="…"` on the
   script tag, or turn it off with `data-teaser="off"`. The button also gets a hover
   tooltip, "Chat with us" unless `data-title` is set.

## How the AI is constrained

The guardrails are fixed text the owner can't edit (`prompt.ts`):

- It answers only from the owner's facts. If something isn't there it says so and
  offers to take a message. It never invents prices, availability, policies or services.
- If asked, it says plainly that it's an AI assistant. The widget footer says
  "AI assistant · Powered by VisionWorkx".
- No medical, legal, financial or safety advice. For emergencies it tells people to call 911.
- It never asks for payment details, passwords, social security numbers or health details.
- It books only when the linked module is a **live booking module in the same
  workspace** with at least one service (`linkedBooking()`). Otherwise it can only
  take messages. Bookings use the booking module's real slot logic, so the
  database still rejects double-booking.

## Where leads and bookings land

Each message or booking is saved as an **ordinary submission** (`lead.ts`):

- Messages belong to the receptionist module. Bookings belong to the linked
  booking module and also appear in its bookings list, with reminders and
  calendar sync like a normal booking.
- A `submission.created` event goes out, so **revalor-automation** emails the
  owner an alert (plus the customer confirmation). The workspace webhook fires too.
- On the **Submissions** board, a lead marked "Website chat (AI receptionist)"
  shows the chat transcript.

## Data model (modules project)

| Table | Holds |
| --- | --- |
| `vw_receptionist_conversations` | One row per chat (or, later, call): channel, message count, linked submission, visitor token hash, tokens and cost |
| `vw_receptionist_messages` | The transcript (visitor / assistant, max 4,000 characters each) |
| `vw_receptionist_numbers` | Phone numbers, at most one active per workspace (voice, not used yet) |
| `vw_receptionist_calls` | Phone calls (voice, not used yet) |
| `vw_receptionist_usage` | Monthly counters per workspace: chats, voice seconds |

`vw_receptionist_add_usage()` adds to the monthly counter in one atomic step.
Only the service role can run it.

Who can see what:

- Business logins (owners and staff) can **read** their own workspace's rows in
  these tables, and never another workspace's.
- Nobody signed in can write to them. Every write goes through the VisionWorkx
  server with the service role.
- Even owners can't see the visitor token hash or the token and cost columns on
  conversations, the cost column on calls (`20261010000012`), or the voice
  provider's agent id on numbers.
- Website visitors never touch the database directly. A chat is continued only
  with its id plus a random token held by the visitor's browser (only its
  sha256 is stored), so nobody can read or continue someone else's chat.

The migration also widens two checks in place: `vw_modules.type` now allows
`receptionist`, and `vw_usage_alerts.kind` allows `chats_80`, `chats_100`,
`chats_150`, `voice_80`, `voice_100`. It's already applied to the modules project.

## Limits and abuse caps

Chats per month by plan (`lib/modules/plans.ts`): **Starter 300 / Growth 1,500 /
Pro 5,000**. This is a soft limit, like submissions: the owner is emailed at 80%
and 100%, and new chats pause at 150%. A new chat counts only after it gets a real reply.

Enforced on the server, so steering the model can't get around them:

- At most 1 booking and 1 message saved per conversation.
- 5 new chats per visitor IP per hour per module.
- 20 visitor turns and $0.15 of Claude spend per conversation. After that the
  visitor is asked to contact the business directly.
- 1,000 turns per workspace per day.
- 30 messages per IP per 10 minutes and 600 per module per hour.
- Messages up to 1,000 characters. Request bodies up to 8 KB.
- Leads count toward the plan's submissions and respect the same soft limit.
- The chat only answers on the workspace's own domains, and only while the module
  is live and billing allows service. A filled honeypot gets the greeting back
  without calling Claude.

## Cost

Claude Haiku 5.5 (`claude-haiku-5-5`), run with thinking disabled at `low`
effort, replies capped at 520 tokens, business facts cached as the system
prompt. Haiku 5.5 is roughly 10× cheaper per token than the Haiku 4.5 it
replaced, so estimated (from list prices, not yet measured) at well under a cent
a conversation; $0.15 is the hard cap per conversation. Usage is logged to
`ai_usage_log` as `receptionist_chat` (live chats) and `receptionist_setup`
(drafts and Test it).

### Cost circuit-breaker (internal, operator-facing)

On top of the client-facing **count** allowance (`chatsPerMonth`), a workspace's
month-to-date receptionist **chat** spend is gated against a fraction of its plan
price. The ceiling is **40% of the plan's monthly list price**
(`COST_CEILING_FRACTION` in `lib/modules/plans.ts`); when month-to-date chat cost
reaches **75% of the ceiling** (`COST_ALERT_FRACTION`) the operator gets an alert
and chat keeps running, and at **100% of the ceiling** chat pauses for the rest of
the month (the visitor sees the same contact-us fallback as a count pause, and the
owner gets the generic upgrade nudge). Month-to-date cost is summed from
`vw_receptionist_conversations.cost_usd` (`chatCostThisMonth`); the gate is
`decideNewChat`, applied at new-conversation start in the chat route. Chat is the
only AI spend gated this way: drafts are owner-initiated and count-capped, voice is
already hard-capped, and the shared `ai_usage_log` has no `workspace_id` to attribute
total AI cost per workspace. Operator alerts are an email to `OPERATOR_ALERT_EMAIL`
plus a deduped `vw_usage_alerts` row (kinds `chat_cost_75` / `chat_cost_100`) — **not**
an Odin post (the public chat route has no machine key). The client usage warning
fires at **75%** of the count allowance (was 80%).

## Env vars

None required for chat. It uses the existing `ANTHROPIC_API_KEY` and the modules
Supabase variables. Optional: `OPERATOR_ALERT_EMAIL` for the cost circuit-breaker's
operator alerts (falls back to `info@revalorllc.com`).

## How to test

- Unit tests: `lib/receptionist/receptionist.test.ts` (`npm test`).
- QA: `visionworkx/receptionist/chat-widget` (smoke: open the chat on a host page,
  get a reply, conversation and usage recorded) and
  `visionworkx/receptionist/chat-guards` (another origin is refused, a wrong token
  can't continue a chat, a draft receptionist doesn't answer).
- `scripts/modules-isolation-test.mjs` covers the receptionist tables: own
  workspace only, hidden columns, no client writes, usage function server-only.

## Rollback

Revert the PR. The migration is additive apart from the two widened checks, so the
tables can stay in place.

## Phone (voice)

Arrives in a follow-up change. The tables, voice-minute plan limits
(Starter 60 / Growth 300 / Pro 500 minutes) and `voice_*` alert kinds are already
in place. Nothing answers calls yet.
