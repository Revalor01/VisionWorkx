import type { Metadata } from "next";
import { hubLinker } from "@/lib/hub/request";
import { hubUrl } from "@/lib/hub/host";
import GetListedClient from "./GetListedClient";
import { HUB_JOIN_PATH } from "@/lib/hub/config";

export const metadata: Metadata = {
  title: "Get your business listed",
  description: "Pick a Revalor Hub plan, gather what’s on the checklist and send it to us. We build your listing and microsite for you.",
  alternates: { canonical: hubUrl("/get-listed") },
};

export default async function GetListedPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { plan } = await searchParams;
  const href = await hubLinker();
  return <GetListedClient urlPlan={typeof plan === "string" ? plan : undefined} joinHref={href(HUB_JOIN_PATH)} directoryHref={href("/")} compareHref={href("/microsite-vs-website")} legal={{ terms: href("/terms"), privacy: href("/privacy"), prohibited: href("/prohibited-businesses") }} />;
}
