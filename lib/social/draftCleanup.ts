// Old-draft clean-up: which drafts are safe to offer for deletion.
// Only plain drafts qualify: not part of a monthly plan, not a Renaissance campaign post, not approved/scheduled/posted/failed.

export interface CleanupRow {
  id: string;
  status: string;
  month_plan_id: string | null;
}

export function isCleanable(row: CleanupRow, campaignPostIds: ReadonlySet<string>): boolean {
  return row.status === "draft" && !row.month_plan_id && !campaignPostIds.has(row.id);
}

export function cleanableIds<T extends CleanupRow>(rows: T[], campaignPostIds: ReadonlySet<string>): T[] {
  return rows.filter((r) => isCleanable(r, campaignPostIds));
}
