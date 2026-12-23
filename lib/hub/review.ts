// Revalor Hub 2.0 review flow (pure, unit tested).
// incomplete (free signup) -> pending (owner submitted) -> approved (Revalor puts it live)
//                                                      -> needs_changes (sent back with a note) -> pending ...
// Going public is still status = 'active', which only the approve action (or the admin PATCH) sets.

import type { HubDraft } from "./editor";
import type { HubStatus } from "./types";

export type ReviewStatus = "incomplete" | "pending" | "needs_changes" | "approved";
export const REVIEW_STATUSES: readonly ReviewStatus[] = ["incomplete", "pending", "needs_changes", "approved"];
export const REVIEW_NOTE_MAX = 1000;
export const ABOUT_MIN = 40;

/** What still has to be filled in (on the PUBLISHED version) before the owner can submit. Empty = ready. */
export function submissionGaps(live: Pick<HubDraft, "profile" | "categories">): string[] {
  const p = live.profile;
  const gaps: string[] = [];
  if (!p.business_name.trim()) gaps.push("Business name");
  if (!live.categories.length) gaps.push("A category");
  if (p.about.trim().length < ABOUT_MIN) gaps.push(`A description (at least ${ABOUT_MIN} characters)`);
  if (!p.phone.trim() && !p.email.trim()) gaps.push("A phone number or email for customers");
  if (!p.city.trim() && !p.service_area.length) gaps.push("Your town or the area you serve");
  return gaps;
}

export function canSubmit(review: ReviewStatus): boolean {
  return review === "incomplete" || review === "needs_changes";
}

export interface ReviewCard {
  tone: "info" | "wait" | "warn" | "live" | "off";
  title: string;
  body: string;
}

/** The status card at the top of the owner's Hub page; null when there is nothing to say
 *  (an approved draft is one Revalor is still setting up, e.g. a paid build). */
export function reviewCard(status: HubStatus, review: ReviewStatus, note: string | null): ReviewCard | null {
  if (status === "active") return { tone: "live", title: "Your listing is live", body: "Customers can find you on Revalor Hub. Changes you publish show straight away." };
  if (review === "pending") return { tone: "wait", title: "Submitted for review", body: "Thanks. We check every listing against our Terms, usually within 2 business days, and email you when it’s live." };
  if (review === "needs_changes") return { tone: "warn", title: "Changes needed", body: note?.trim() || "Please update your listing and submit it again." };
  if (review === "approved" && status === "draft") return null;
  if (review === "approved") return { tone: "off", title: "Your listing is turned off", body: "It isn’t showing on Revalor Hub right now. Contact Revalor to turn it back on." };
  return { tone: "info", title: "Finish your listing", body: "Complete your profile below, publish it, then submit it for review. It stays private until we approve it." };
}

export type ReviewAction = { action: "approve" } | { action: "send_back"; note: string };

export function parseReviewAction(raw: unknown): { ok: true; value: ReviewAction } | { ok: false; error: string } {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (b.action === "approve") return { ok: true, value: { action: "approve" } };
  if (b.action === "send_back") {
    const note = typeof b.note === "string" ? b.note.trim() : "";
    if (!note) return { ok: false, error: "Add a note telling the owner what to change." };
    if (note.length > REVIEW_NOTE_MAX) return { ok: false, error: `The note can be at most ${REVIEW_NOTE_MAX} characters.` };
    return { ok: true, value: { action: "send_back", note } };
  }
  return { ok: false, error: "action must be approve or send_back." };
}

/** Which review states each admin action may start from. */
export function actionAllowed(action: ReviewAction["action"], review: ReviewStatus): boolean {
  return action === "approve" ? review === "pending" || review === "needs_changes" || review === "incomplete" : review === "pending";
}

export function ownerEmail(kind: "approved" | "needs_changes", p: { business: string; profileUrl: string; editorUrl: string; note?: string }): { subject: string; text: string } {
  if (kind === "approved") {
    return {
      subject: `${p.business} is live on Revalor Hub`,
      text: [
        "Good news: your Revalor Hub listing has been approved and is live.", "",
        `See it here: ${p.profileUrl}`, "",
        `You can update your details, hours and photos any time: ${p.editorUrl}`, "",
        "Revalor Hub",
      ].join("\n") + "\n",
    };
  }
  return {
    subject: `Your Revalor Hub listing needs a few changes`,
    text: [
      `We reviewed the listing for ${p.business} and it needs a few changes before it can go live:`, "",
      p.note ?? "", "",
      `Update it here, publish, then submit it again: ${p.editorUrl}`, "",
      "Questions? Just reply to this email.", "",
      "Revalor Hub",
    ].join("\n") + "\n",
  };
}
