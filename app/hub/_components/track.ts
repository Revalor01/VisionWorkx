// Sends one Revalor Hub usage event (see lib/hub/events.ts). Fire and forget: no cookies,
// nothing personal, never blocks a click. HubTracker sets the endpoint for this host.

let endpoint = "";
export function setTrackEndpoint(url: string) {
  endpoint = url;
}

export function track(event: string, extra: { slug?: string; source?: string } = {}) {
  if (!endpoint || typeof navigator === "undefined") return;
  const body = JSON.stringify({ event, ...extra });
  try {
    // keepalive lets it finish after the visitor leaves the page (like sendBeacon); text/plain keeps
    // it a "simple" request and the server parses the JSON itself.
    if (typeof fetch === "function") {
      void fetch(endpoint, { method: "POST", body, keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(() => {});
      return;
    }
    navigator.sendBeacon?.(endpoint, new Blob([body], { type: "text/plain" }));
  } catch {
    // Tracking must never break the page.
  }
}
