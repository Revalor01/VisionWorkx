#!/usr/bin/env node
// Proves workspace isolation in the VisionWorkx MODULES database (A4 done-condition):
// two workspaces, one owner each; a submission in A must be invisible to B's
// owner, B can't update it, anon can't read anything, staff can't read the
// webhook secret column. Creates its own test users/workspaces and deletes them.
//
// NEVER point this at a database with real client data you care about — it only
// touches rows it creates, but run it on the modules DEV/pre-launch project.
//
// Usage: node --env-file=.env.local scripts/modules-isolation-test.mjs   (Node 22+; on Node 20 use
//        `npx -y node@22 --env-file=.env.local scripts/modules-isolation-test.mjs` — supabase-js needs native WebSocket)
import { createClient } from "@supabase/supabase-js";

const URL = process.env.MODULES_SUPABASE_URL ?? process.env.NEXT_PUBLIC_MODULES_SUPABASE_URL;
const SERVICE = process.env.MODULES_SUPABASE_SERVICE_ROLE_KEY;
const ANON = process.env.NEXT_PUBLIC_MODULES_SUPABASE_ANON_KEY;
if (!URL || !SERVICE || !ANON) {
  console.error("Set MODULES_SUPABASE_URL, MODULES_SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_MODULES_SUPABASE_ANON_KEY");
  process.exit(2);
}
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL, SERVICE, opts);
const tag = `iso-${Date.now().toString(36)}`;
const pw = `T!${crypto.randomUUID()}`;
let failures = 0;
const check = (name, cond) => { console.log(`${cond ? "PASS" : "FAIL"}  ${name}`); if (!cond) failures++; };

const created = { users: [], workspaces: [] };
async function user(email) {
  const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
  if (error) throw error;
  created.users.push(data.user.id);
  const c = createClient(URL, ANON, opts);
  const s = await c.auth.signInWithPassword({ email, password: pw });
  if (s.error) throw s.error;
  return { id: data.user.id, client: c };
}

try {
  const a = await user(`${tag}-a@example.com`);
  const b = await user(`${tag}-b@example.com`);
  const { data: wsA } = await admin.from("vw_workspaces").insert({ name: "Iso A", slug: `${tag}-a` }).select("id").single();
  const { data: wsB } = await admin.from("vw_workspaces").insert({ name: "Iso B", slug: `${tag}-b` }).select("id").single();
  created.workspaces.push(wsA.id, wsB.id);
  await admin.from("vw_workspace_members").insert([
    { workspace_id: wsA.id, user_id: a.id, role: "owner" },
    { workspace_id: wsB.id, user_id: b.id, role: "staff" },
  ]);
  const { data: modA } = await admin.from("vw_modules").insert({ workspace_id: wsA.id, type: "lead_capture", name: "A form" }).select("id").single();
  const { data: subA } = await admin
    .from("vw_submissions")
    .insert({ workspace_id: wsA.id, module_id: modA.id, data: { name: "Secret Customer", email: "c@example.com" } })
    .select("id")
    .single();

  const aSees = await a.client.from("vw_submissions").select("id").eq("id", subA.id);
  check("owner A sees A's submission", aSees.data?.length === 1);

  const bSees = await b.client.from("vw_submissions").select("id, data");
  check("user B sees none of A's submissions", !(bSees.data ?? []).some((r) => r.id === subA.id));

  const bWs = await b.client.from("vw_workspaces").select("id").eq("id", wsA.id);
  check("user B can't see workspace A", (bWs.data ?? []).length === 0);

  const bMods = await b.client.from("vw_modules").select("id").eq("workspace_id", wsA.id);
  check("user B can't see A's modules", (bMods.data ?? []).length === 0);

  await b.client.from("vw_submissions").update({ status: "lost", notes: "hacked" }).eq("id", subA.id);
  const after = await admin.from("vw_submissions").select("status, notes").eq("id", subA.id).single();
  check("user B can't update A's submission", after.data?.status === "new" && after.data?.notes === "");

  const aIns = await a.client.from("vw_submissions").insert({ workspace_id: wsA.id, module_id: modA.id, data: {} });
  check("members can't insert submissions directly", !!aIns.error);

  const aPlan = await a.client.from("vw_workspaces").update({ plan: "pro" }).eq("id", wsA.id);
  const planNow = await admin.from("vw_workspaces").select("plan").eq("id", wsA.id).single();
  check("owners can't change their own plan", !!aPlan.error || planNow.data?.plan !== "pro");

  const secretA = await a.client.from("vw_workspaces").select("webhook_secret").eq("id", wsA.id);
  check("webhook secret not readable by client logins", !!secretA.error);

  const aStatus = await a.client.from("vw_submissions").update({ status: "won" }).eq("id", subA.id);
  const s2 = await admin.from("vw_submissions").select("status").eq("id", subA.id).single();
  check("owner A can update status", !aStatus.error && s2.data?.status === "won");

  const anon = createClient(URL, ANON, opts);
  const anonSubs = await anon.from("vw_submissions").select("id");
  const anonWs = await anon.from("vw_workspaces").select("id");
  check("anonymous can't read submissions", (anonSubs.data ?? []).length === 0);
  check("anonymous can't read workspaces", (anonWs.data ?? []).length === 0);

  const anonEv = await anon.from("vw_events").select("id");
  const bEv = await b.client.from("vw_events").select("id");
  check("events queue is server-only", (anonEv.data ?? []).length === 0 && (bEv.data ?? []).length === 0);

  const rate = await a.client.rpc("vw_rate_check", { p_key: "x", max_hits: 1, window_seconds: 1 });
  check("rate-limit function is server-only", !!rate.error);

  // ── calendar connections (encrypted Google tokens): server-only, even for the owner ──
  await admin.from("vw_calendar_connections").insert({ workspace_id: wsA.id, refresh_token_enc: "v1.test.test.test", account_email: "cal@example.com" });
  const aCal = await a.client.from("vw_calendar_connections").select("workspace_id, refresh_token_enc");
  const anonCal = await anon.from("vw_calendar_connections").select("workspace_id");
  check("calendar tokens hidden from the workspace's own owner", (aCal.data ?? []).length === 0);
  check("calendar tokens hidden from anonymous", (anonCal.data ?? []).length === 0);
  await a.client.from("vw_calendar_connections").update({ account_email: "hacked@example.com" }).eq("workspace_id", wsA.id);
  const calNow = await admin.from("vw_calendar_connections").select("account_email").eq("workspace_id", wsA.id).single();
  check("owner can't change a calendar connection directly", calNow.data?.account_email === "cal@example.com");
  const bCalIns = await b.client.from("vw_calendar_connections").insert({ workspace_id: wsB.id, refresh_token_enc: "x" });
  check("members can't create calendar connections", !!bCalIns.error);

  // ── AI receptionist: members read their own conversations only; hidden columns; no client writes ──
  const { data: recA } = await admin.from("vw_modules").insert({ workspace_id: wsA.id, type: "receptionist", name: "A receptionist" }).select("id").single();
  const { data: convA } = await admin
    .from("vw_receptionist_conversations")
    .insert({ workspace_id: wsA.id, module_id: recA.id, channel: "chat", visitor_hash: "secret-hash", cost_usd: 0.01 })
    .select("id")
    .single();
  await admin.from("vw_receptionist_messages").insert({ conversation_id: convA.id, workspace_id: wsA.id, role: "visitor", content: "Secret question" });
  const aConv = await a.client.from("vw_receptionist_conversations").select("id").eq("id", convA.id);
  check("owner A sees A's receptionist conversation", aConv.data?.length === 1);
  const aHash = await a.client.from("vw_receptionist_conversations").select("visitor_hash").eq("id", convA.id);
  check("visitor token hash not readable by client logins", !!aHash.error);
  const aCost = await a.client.from("vw_receptionist_conversations").select("cost_usd").eq("id", convA.id);
  check("AI cost columns not readable by client logins", !!aCost.error);
  await admin.from("vw_receptionist_calls").insert({ workspace_id: wsA.id, conversation_id: convA.id, provider_call_id: `${tag}-call`, cost_usd: 0.25 });
  const aCallCost = await a.client.from("vw_receptionist_calls").select("cost_usd").eq("provider_call_id", `${tag}-call`);
  const aCall = await a.client.from("vw_receptionist_calls").select("duration_seconds").eq("provider_call_id", `${tag}-call`);
  check("call cost not readable by client logins (owner still sees the call)", !!aCallCost.error && aCall.data?.length === 1);
  const bConv = await b.client.from("vw_receptionist_conversations").select("id").eq("id", convA.id);
  const bMsg = await b.client.from("vw_receptionist_messages").select("id").eq("conversation_id", convA.id);
  check("user B can't see A's receptionist conversations or messages", (bConv.data ?? []).length === 0 && (bMsg.data ?? []).length === 0);
  const anonMsg = await anon.from("vw_receptionist_messages").select("id");
  check("anonymous can't read receptionist messages", (anonMsg.data ?? []).length === 0);
  const aMsgIns = await a.client.from("vw_receptionist_messages").insert({ conversation_id: convA.id, workspace_id: wsA.id, role: "assistant", content: "forged" });
  check("members can't write receptionist messages", !!aMsgIns.error);
  const aUsage = await a.client.rpc("vw_receptionist_add_usage", { p_workspace: wsA.id, p_period: "2026-01", p_chats: -100, p_voice_seconds: 0 });
  check("receptionist usage function is server-only", !!aUsage.error);

  // ── self-serve signup ──
  const signup = await anon.auth.signUp({ email: `${tag}-direct@example.com`, password: pw });
  if (signup.data?.user?.id) created.users.push(signup.data.user.id);
  check("public Supabase signup stays disabled (accounts only via /api/start)", !!signup.error);

  const ownIns = await a.client.from("vw_workspaces").insert({ name: "Sneaky", slug: `${tag}-sneaky`, self_serve: true, created_by: a.id }).select("id");
  if (ownIns.data?.[0]?.id) created.workspaces.push(ownIns.data[0].id);
  check("logins can't create workspaces directly", !!ownIns.error);

  for (const [col, val] of [["self_serve", true], ["created_by", b.id], ["install_requested_at", new Date().toISOString()], ["billing_status", "comped"]]) {
    const r = await a.client.from("vw_workspaces").update({ [col]: val }).eq("id", wsA.id);
    const now = await admin.from("vw_workspaces").select(col).eq("id", wsA.id).single();
    check(`owners can't set ${col}`, !!r.error || JSON.stringify(now.data?.[col]) !== JSON.stringify(val));
  }

  const { error: dupErr } = await admin.from("vw_workspaces").insert([
    { name: "SS 1", slug: `${tag}-ss1`, self_serve: true, created_by: a.id },
  ]);
  const { data: ss1 } = await admin.from("vw_workspaces").select("id").eq("slug", `${tag}-ss1`).maybeSingle();
  if (ss1) created.workspaces.push(ss1.id);
  const second = await admin.from("vw_workspaces").insert({ name: "SS 2", slug: `${tag}-ss2`, self_serve: true, created_by: a.id }).select("id");
  if (second.data?.[0]?.id) created.workspaces.push(second.data[0].id);
  check("one self-serve workspace per user (DB-enforced)", !dupErr && second.error?.code === "23505");

  // ── Revalor Hub (vw_hub_*): public sees only active/visible/live rows ────────
  const hubAnon = createClient(URL, ANON, opts);
  const hubIns = await admin.from("vw_hub_listings").insert([
    { workspace_id: wsA.id, slug: `${tag}-hub-a`, business_name: "Hub A", status: "active" },
    { workspace_id: wsB.id, slug: `${tag}-hub-b`, business_name: "Hub B", status: "draft" },
  ]);
  if (hubIns.error) throw new Error(`hub listings: ${hubIns.error.message}`);
  await admin.from("vw_hub_sections").insert([
    { workspace_id: wsA.id, type: "services", content: { items: [{ name: "Shown" }] }, visible: true },
    { workspace_id: wsA.id, type: "faq", content: {}, visible: false },
    { workspace_id: wsB.id, type: "services", content: {}, visible: true },
  ]);
  const past = new Date(Date.now() - 86400000).toISOString();
  // Same keys in every row: a bulk insert sends missing keys as NULL, not the column default.
  const placeIns = await admin.from("vw_hub_placements").insert([
    { workspace_id: wsA.id, type: "featured", starts_at: new Date(Date.now() - 60000).toISOString(), ends_at: new Date(Date.now() + 86400000).toISOString() },
    { workspace_id: wsA.id, type: "spotlight", starts_at: new Date(Date.now() - 2 * 86400000).toISOString(), ends_at: past },
  ]);
  if (placeIns.error) throw new Error(`hub placements: ${placeIns.error.message}`);
  const anonListings = (await hubAnon.from("vw_hub_listings").select("slug").in("workspace_id", [wsA.id, wsB.id])).data ?? [];
  check("public sees the active Hub listing", anonListings.some((r) => r.slug === `${tag}-hub-a`));
  check("public can't see a draft Hub listing", !anonListings.some((r) => r.slug === `${tag}-hub-b`));
  const anonSections = (await hubAnon.from("vw_hub_sections").select("workspace_id, visible").in("workspace_id", [wsA.id, wsB.id])).data ?? [];
  check("public sees only visible sections of active listings", anonSections.length === 1 && anonSections[0].visible && anonSections[0].workspace_id === wsA.id);
  const anonPlacements = (await hubAnon.from("vw_hub_placements").select("type").eq("workspace_id", wsA.id)).data ?? [];
  check("public sees only running placements", anonPlacements.length === 1 && anonPlacements[0].type === "featured");
  const hubAnonWs = (await hubAnon.from("vw_workspaces").select("id").in("id", [wsA.id, wsB.id])).data ?? [];
  check("public still can't read workspaces", hubAnonWs.length === 0);
  await admin.from("vw_hub_listings").update({ street: "9 Home Ln", postal_code: "19901", show_address: false }).eq("workspace_id", wsA.id);
  const hiddenStreet = await hubAnon.from("vw_hub_listings").select("street").eq("workspace_id", wsA.id);
  check("public can't read the raw street column", !!hiddenStreet.error);
  const pubStreet = (await hubAnon.from("vw_hub_listings").select("public_street, public_postal_code").eq("workspace_id", wsA.id)).data?.[0];
  check("hidden address stays hidden from the public", pubStreet && pubStreet.public_street === null && pubStreet.public_postal_code === null);
  await admin.from("vw_hub_listings").update({ subdomain: `${tag}-a` }).eq("workspace_id", wsA.id);
  await admin.from("vw_hub_listings").update({ subdomain: `${tag}-b` }).eq("workspace_id", wsB.id);
  const siteRows = (await hubAnon.from("vw_hub_listings").select("subdomain").in("subdomain", [`${tag}-a`, `${tag}-b`])).data ?? [];
  check("public can look up an active microsite address, not a draft's", siteRows.length === 1 && siteRows[0].subdomain === `${tag}-a`);
  const reserved = await admin.from("vw_hub_listings").update({ subdomain: "admin" }).eq("workspace_id", wsA.id);
  check("reserved microsite names are refused", !!reserved.error);
  const anonWrite = await hubAnon.from("vw_hub_listings").insert({ workspace_id: wsB.id, slug: `${tag}-x`, business_name: "X" });
  check("public can't create Hub listings", !!anonWrite.error);
  const bDraft = (await b.client.from("vw_hub_listings").select("slug").eq("workspace_id", wsB.id)).data ?? [];
  check("member sees own draft Hub listing", bDraft.length === 1);
  const aDraft = (await a.client.from("vw_hub_listings").select("slug").eq("workspace_id", wsB.id)).data ?? [];
  check("other workspace can't see that draft", aDraft.length === 0);
  const ownerEdit = await a.client.from("vw_hub_listings").update({ tier: "pro" }).eq("workspace_id", wsA.id).select("tier");
  const tierNow = (await admin.from("vw_hub_listings").select("tier").eq("workspace_id", wsA.id).single()).data?.tier;
  check("owners can't change their Hub tier (Phase 1: server-only writes)", !!ownerEdit.error || tierNow === "listing");

  // ── Revalor Hub Phase 3: editor drafts, publish function, photo bucket ──
  await admin.from("vw_hub_drafts").insert({ workspace_id: wsA.id, data: { profile: { business_name: "Draft" } } });
  const ownDraft = await a.client.from("vw_hub_drafts").select("workspace_id").eq("workspace_id", wsA.id);
  check("owners can't read drafts directly (server routes only)", !!ownDraft.error || (ownDraft.data ?? []).length === 0);
  const linkRows = await a.client.from("vw_hub_upload_links").select("id");
  check("owners can't read the upload-link log", !!linkRows.error || (linkRows.data ?? []).length === 0);
  const anonDraft = await hubAnon.from("vw_hub_drafts").select("workspace_id");
  check("public can't read drafts", !!anonDraft.error || (anonDraft.data ?? []).length === 0);
  const memberPublish = await a.client.rpc("vw_hub_publish", { p_workspace: wsA.id, p_data: { profile: { business_name: "Hacked" } } });
  check("owners can't run publish directly", !!memberPublish.error);
  const anonPublish = await hubAnon.rpc("vw_hub_publish", { p_workspace: wsB.id, p_data: { profile: { business_name: "Hacked" } } });
  check("public can't run publish", !!anonPublish.error);
  const nameNow = (await admin.from("vw_hub_listings").select("business_name").eq("workspace_id", wsA.id).single()).data?.business_name;
  check("listing unchanged by those attempts", nameNow !== "Hacked");
  const png = new Blob([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], { type: "image/png" });
  const memberUpload = await a.client.storage.from("vw-hub-media").upload(`${wsA.id}/${crypto.randomUUID()}.png`, png);
  check("owners can't upload photos directly (signed links only)", !!memberUpload.error);
  const anonUpload = await hubAnon.storage.from("vw-hub-media").upload(`${wsB.id}/${crypto.randomUUID()}.png`, png);
  check("public can't upload photos", !!anonUpload.error);
  const seeded = `${wsA.id}/${crypto.randomUUID()}.png`;
  await admin.storage.from("vw-hub-media").upload(seeded, png, { contentType: "image/png" });
  const anonList = await hubAnon.storage.from("vw-hub-media").list(wsA.id);
  check("public can't list the photo folder", (anonList.data ?? []).length === 0);
  const pub = await fetch(admin.storage.from("vw-hub-media").getPublicUrl(seeded).data.publicUrl);
  check("public can view a photo by its address", pub.ok);
  await admin.storage.from("vw-hub-media").remove([seeded]);
} catch (err) {
  console.error("ERROR", err?.message ?? err);
  failures++;
} finally {
  for (const id of created.workspaces) await admin.from("vw_workspaces").delete().eq("id", id);
  for (const id of created.users) await admin.auth.admin.deleteUser(id);
  console.log(`\n${failures === 0 ? "ALL PASSED" : `${failures} FAILED`} (test data cleaned up)`);
  process.exit(failures === 0 ? 0 : 1);
}
