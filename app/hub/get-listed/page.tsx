import type { Metadata } from "next";
import { hubLinker } from "@/lib/hub/request";
import { hubUrl } from "@/lib/hub/host";
import GetListedClient from "./GetListedClient";

export const metadata: Metadata = {
  title: "Get your business listed",
  description: "Pick a Revalor Hub plan, gather what’s on the checklist and send it to us. We build your listing and microsite for you.",
  alternates: { canonical: hubUrl("/get-listed") },
};

export default async function GetListedPage() {
  const href = await hubLinker();
  return <GetListedClient directoryHref={href("/")} compareHref={href("/microsite-vs-website")} legal={{ terms: href("/terms"), privacy: href("/privacy"), prohibited: href("/prohibited-businesses") }} />;
}
