import type { Metadata } from "next";
import { notFound } from "next/navigation";
import LegalDoc from "@/app/hub/_components/LegalDoc";
import { LEGAL_TITLES, legalText } from "@/lib/hub/legal";

// Every published version stays reachable, so we can show exactly what a customer agreed to.
export async function generateMetadata({ params }: { params: Promise<{ version: string }> }): Promise<Metadata> {
  const { version } = await params;
  return { title: `${LEGAL_TITLES.privacy} (version ${version})`, robots: { index: false } };
}

export default async function Page({ params }: { params: Promise<{ version: string }> }) {
  const { version } = await params;
  if (!legalText("privacy", version)) notFound();
  return <LegalDoc kind="privacy" version={version} />;
}
