"use client";

export default function HubError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div style={{ maxWidth: 560, margin: "0 auto", padding: "80px 16px", textAlign: "center" }}>
      <h1 style={{ fontSize: 28, margin: 0, color: "#0b1f4b" }}>Something went wrong</h1>
      <p style={{ marginTop: 8, color: "#46526f" }}>We couldn&apos;t load the directory just now. Please try again.</p>
      <button
        onClick={reset}
        className="hub-btn hub-btn-navy"
        style={{ marginTop: 24, border: 0, cursor: "pointer", background: "#0b1f4b", color: "#fff", minHeight: 48, padding: "0 24px", borderRadius: 12, font: "inherit", fontWeight: 600 }}
      >
        Try again
      </button>
    </div>
  );
}
