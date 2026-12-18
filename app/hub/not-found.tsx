import Link from "next/link";
import { hubLinker } from "@/lib/hub/request";

export default async function HubNotFound() {
  const href = await hubLinker();
  return (
    <div className="hub-wrap" style={{ maxWidth: 560, padding: "80px 16px", textAlign: "center" }}>
      <h1 style={{ fontSize: 28 }}>We couldn&apos;t find that page</h1>
      <p style={{ marginTop: 8, color: "#46526f" }}>The business may have moved or the link may be mistyped.</p>
      <div style={{ marginTop: 24, display: "flex", justifyContent: "center", gap: 12, flexWrap: "wrap" }}>
        <Link href={href("/")} className="hub-btn hub-btn-navy">
          Go to the Hub
        </Link>
        <Link href={href("/search")} className="hub-btn hub-btn-outline">
          Browse businesses
        </Link>
      </div>
    </div>
  );
}
