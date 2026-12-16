// Per-request Hub helpers for server components.

import { headers } from "next/headers";
import { HUB_HOST_HEADER, hubHref } from "./host";

/** True when this request came in on a Hub host (set by middleware.ts). */
export async function onHubHost(): Promise<boolean> {
  return (await headers()).get(HUB_HOST_HEADER) === "1";
}

/** Link builder for the current request: "/b/acme" on the Hub host, "/hub/b/acme" elsewhere. */
export async function hubLinker(): Promise<(path: string) => string> {
  const on = await onHubHost();
  return (path: string) => hubHref(path, on);
}
