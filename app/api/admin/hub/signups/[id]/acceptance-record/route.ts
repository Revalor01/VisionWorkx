import { NextRequest, NextResponse } from "next/server";
import { bad, hubAdminGate } from "@/lib/hub/adminServer";
import { buildAcceptanceRecord, renderRecordHtml } from "@/lib/hub/acceptanceRecord";

// GET /api/admin/hub/signups/<id>/acceptance-record[?format=json|html]
// The evidence for a card dispute: every Terms acceptance for this customer, what they were shown, and
// the exact Terms text. "json" (default) downloads a file; "html" is a printable page (Save as PDF).
const ID_RE = /^[0-9a-f-]{36}$/;
const noStore = { "Cache-Control": "no-store" };

export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const denied = await hubAdminGate(req);
  if (denied) return denied;
  const { id } = await props.params;
  if (!ID_RE.test(id)) return bad("No such signup.", 404);
  const format = req.nextUrl.searchParams.get("format") === "html" ? "html" : "json";
  let rec;
  try {
    rec = await buildAcceptanceRecord(id);
  } catch (err) {
    console.error("[hub/acceptance-record]", err instanceof Error ? err.message : err);
    return bad("Couldn't build the record.", 500);
  }
  if (!rec) return bad("No such signup.", 404);
  if (format === "html") {
    return new NextResponse(renderRecordHtml(rec), { headers: { ...noStore, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" } });
  }
  return new NextResponse(JSON.stringify(rec, null, 2), {
    headers: { ...noStore, "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="hub-acceptance-record-${id}.json"` },
  });
}
