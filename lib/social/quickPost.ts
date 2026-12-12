import type { SocialPlatform } from "@/lib/database.types";
import { canAutoUse } from "@/lib/social/videoUsage";

// Plan tab "Quick post": pick a product, the app picks an approved video and
// sends it to every platform at once. Pure helpers (the route is
// app/api/social/plan/quick-post).

/** Every platform a quick post goes to, in the order they're shown. */
export const QUICK_PLATFORMS: SocialPlatform[] = ["facebook", "instagram", "tiktok", "youtube"];

/** Which of the four are connected (sent) and which aren't (skipped, and said so). */
export function quickPostPlatforms(connected: SocialPlatform[]): { send: SocialPlatform[]; skipped: SocialPlatform[] } {
  return { send: QUICK_PLATFORMS.filter((p) => connected.includes(p)), skipped: QUICK_PLATFORMS.filter((p) => !connected.includes(p)) };
}

export interface QuickVideo {
  id: string;
  product: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

export type QuickPick<T extends QuickVideo> = { video: T; reason: "fresh" | "rested" | "reused" | "chosen" };

/**
 * The video a quick post uses for a product (a video with no product is company-wide, "revalor"): one that's never
 * been used (newest first), else one whose 30-day rest is over, else the least recently used. `chosenId` overrides.
 * Null when the product has no approved video. Pure.
 */
export function pickQuickVideo<T extends QuickVideo>(videos: T[], product: string, chosenId?: string | null, now: Date = new Date()): QuickPick<T> | null {
  const mine = videos.filter((v) => (v.product ?? "revalor") === product);
  if (chosenId) {
    const chosen = mine.find((v) => v.id === chosenId);
    return chosen ? { video: chosen, reason: "chosen" } : null;
  }
  const newest = (a: T, b: T) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0);
  const fresh = mine.filter((v) => !v.lastUsedAt).sort(newest);
  if (fresh.length) return { video: fresh[0], reason: "fresh" };
  const rested = mine.filter((v) => canAutoUse(v.lastUsedAt, now)).sort(newest);
  if (rested.length) return { video: rested[0], reason: "rested" };
  const oldestUse = [...mine].sort((a, b) => ((a.lastUsedAt ?? "") < (b.lastUsedAt ?? "") ? -1 : 1));
  return oldestUse.length ? { video: oldestUse[0], reason: "reused" } : null;
}

/** "now" or an ISO time between a minute ago and 90 days ahead → the Date, else null. */
export function parseWhen(when: unknown, now: Date = new Date()): { at: Date; immediate: boolean } | null {
  if (when === "now" || when === undefined || when === null || when === "") return { at: now, immediate: true };
  if (typeof when !== "string") return null;
  const t = Date.parse(when);
  if (!Number.isFinite(t) || t < now.getTime() - 60_000 || t > now.getTime() + 90 * 86_400_000) return null;
  return { at: new Date(t), immediate: false };
}
