"use server";

import { createHash, randomBytes } from "crypto";
import { headers } from "next/headers";
import { modulesConfigured, modulesServiceClient } from "@/lib/modules/supabase";
import { sendAuthEmail } from "@/lib/modules/authLinks";
import { isQaEmail } from "@/lib/modules/testWorkspaces";
import { parseCreate } from "@/lib/hub/admin";
import { createTenant } from "@/lib/hub/adminServer";
import { clientIp, recordAcceptance } from "@/lib/hub/acceptanceServer";
import { getCategories } from "@/lib/hub/data";
import { joinSlugCandidates, parseJoin } from "@/lib/hub/join";
import { sendHubMail, TEAM_EMAIL } from "@/lib/hub/mail";
import { checkAcceptance } from "@/lib/hub/terms";
import { recordHubEvent } from "@/lib/hub/eventsServer";

// Free Revalor Hub signup. A server action (not an /api route) so it works on the Hub host, where
// every path is rewritten under /hub. In order: proof of agreement, the login, the workspace with a
// DRAFT listing (review_status 'incomplete', never public until Revalor approves it), then a
// sign-in link that lands the owner in their listing editor. Supabase public signup stays disabled:
// the account is made here with the admin API, after validation and rate limiting.

export type JoinResult = { ok: true } | { ok: false; error: string };

const appOrigin = () => (process.env.NEXT_PUBLIC_APP_URL || "https://vision-workx.vercel.app").replace(/\/$/, "");
const TRY_AGAIN = "We couldn’t set up your listing just now. Please try again, or email info@revalorllc.com.";

export async function joinHub(raw: unknown): Promise<JoinResult> {
  const body = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  // Honeypot: pretend success so bots learn nothing.
  if (typeof body.company_url === "string" && body.company_url.trim()) return { ok: true };
  if (!modulesConfigured()) return { ok: false, error: TRY_AGAIN };

  let active: Set<string>;
  try {
    active = new Set((await getCategories()).map((c) => c.slug)); // the public client only sees active ones
  } catch {
    active = new Set();
  }
  const parsed = parseJoin(raw, active);
  if (!parsed.ok) return parsed;
  const j = parsed.value;

  // Clickwrap: checked on the server, never trusted from the page.
  const accepted = checkAcceptance(raw);
  if (!accepted.ok) return accepted;

  const h = await headers();
  const db = modulesServiceClient();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const salt = process.env.MODULES_SUPABASE_SERVICE_ROLE_KEY?.slice(-24) ?? "vw";
  const ipKey = createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
  const [perIp, perEmail, all] = await Promise.all([
    db.rpc("vw_rate_check", { p_key: `hubjoin:ip:${ipKey}`, max_hits: 5, window_seconds: 3600 }),
    db.rpc("vw_rate_check", { p_key: `hubjoin:email:${j.email}`, max_hits: 3, window_seconds: 86400 }),
    db.rpc("vw_rate_check", { p_key: "hubjoin:all", max_hits: 40, window_seconds: 3600 }),
  ]);
  if (perIp.error || perEmail.error || all.error) return { ok: false, error: TRY_AGAIN }; // this creates accounts: fail closed
  if (perIp.data === false || perEmail.data === false || all.data === false) {
    return { ok: false, error: "Too many attempts. Please try again later." };
  }

  // 1. Proof of agreement. No row, no listing.
  try {
    await recordAcceptance({ email: j.email, tier: "listing", billing: "monthly", ip: clientIp(h.get("x-forwarded-for")), userAgent: h.get("user-agent") });
  } catch (err) {
    console.error("[hub/join] acceptance", err instanceof Error ? err.message : err);
    return { ok: false, error: "We couldn’t record your agreement just now, so nothing was set up. Please try again." };
  }

  // 2. The login: new (created confirmed, see lib/modules/startSignIn.ts) or the one this email already has.
  const userId = await findOrCreateUser(j.email, j.name);
  if (!userId) return { ok: false, error: TRY_AGAIN };

  // 3. Workspace + draft listing, trying a few addresses if the first is taken.
  let workspaceId: string | null = null;
  for (const slug of joinSlugCandidates(j.business, j.city, () => randomBytes(2).toString("hex"))) {
    const v = parseCreate({ business_name: j.business, slug, tier: "listing", email: j.email, phone: j.phone || undefined, city: j.city, region: j.region || undefined, categories: j.category ? [j.category] : [] });
    if (!v.ok) continue;
    const made = await createTenant(db, v.value, `${appOrigin()}/workspace/auth/confirm`, { join: { ownerUserId: userId } });
    if (made.ok) {
      workspaceId = made.workspaceId;
      break;
    }
    if (made.status !== 409) {
      console.error("[hub/join] createTenant", made.status, made.error);
      return { ok: false, error: TRY_AGAIN };
    }
  }
  if (!workspaceId) return { ok: false, error: TRY_AGAIN };
  const { data: ws } = await db.from("vw_workspaces").select("slug").eq("id", workspaceId).single();

  // 4. Sign-in link straight to the listing editor.
  const sent = await sendAuthEmail("sign_in", j.email, appOrigin(), ws?.slug ? `/workspace/${ws.slug}/hub` : "/workspace");
  if (sent === "failed" || sent === "no_account") {
    console.error("[hub/join] sign-in email", sent);
    return { ok: false, error: "Your listing is set up, but we couldn’t send your sign-in email. Use Sign In on this site to get a new link." };
  }

  await recordHubEvent("hub_signup_completed", { workspaceId, source: "join" });

  // 5. Let the team know (best effort). Nothing is public until it's submitted and approved.
  if (!isQaEmail(j.email)) {
    await sendHubMail({
      to: TEAM_EMAIL,
      replyTo: j.email,
      subject: `New free Hub signup: ${j.business}`,
      text: [
        `${j.name} signed up for a free Revalor Hub listing.`, "",
        `Business: ${j.business}`, `Email: ${j.email}`, `Phone: ${j.phone || "not given"}`, `Town: ${[j.city, j.region].filter(Boolean).join(", ")}`,
        `Category: ${j.category || "not chosen"}`, `Workspace: ${ws?.slug ?? workspaceId}`, "",
        "The listing is a private draft. It reaches your review queue when the owner submits it.",
      ].join("\n") + "\n",
    });
  }
  return { ok: true };
}

async function findOrCreateUser(email: string, name: string): Promise<string | null> {
  const db = modulesServiceClient();
  const { data, error } = await db.auth.admin.createUser({ email, email_confirm: true, user_metadata: { full_name: name, signup_source: "hub_join" } });
  if (data?.user) return data.user.id;
  if (error && !/already|registered|exists/i.test(error.message)) {
    console.error("[hub/join] createUser", error.status, error.code);
    return null;
  }
  // Existing account: generateLink is the admin API's lookup by email (the link itself is discarded).
  const found = await db.auth.admin.generateLink({ type: "magiclink", email });
  const user = found.data?.user;
  if (!user) {
    console.error("[hub/join] account lookup", found.error?.status, found.error?.code);
    return null;
  }
  if (!user.email_confirmed_at) {
    // Only the inbox owner can use the emailed link, so confirming here is safe (see lib/modules/startSignIn.ts).
    const { error: ue } = await db.auth.admin.updateUserById(user.id, { email_confirm: true });
    if (ue) console.error("[hub/join] confirm existing", ue.status, ue.code);
  }
  return user.id;
}
