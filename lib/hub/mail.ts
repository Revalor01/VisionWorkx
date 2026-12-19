import "server-only";

// Plain-text email through Resend (same raw-fetch pattern as the Get listed form). Returns false instead
// of throwing: callers decide whether a failed email matters.
export async function sendHubMail(p: { to: string; subject: string; text: string; replyTo?: string }): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: "Revalor Hub <hub@notify.revalorllc.com>", to: [p.to], reply_to: p.replyTo ?? "info@revalorllc.com", subject: p.subject, text: p.text }),
    });
    if (!res.ok) console.error("[hub/mail] Resend", res.status);
    return res.ok;
  } catch (err) {
    console.error("[hub/mail]", err instanceof Error ? err.message : err);
    return false;
  }
}

export const TEAM_EMAIL = "admin@revalorllc.com";
