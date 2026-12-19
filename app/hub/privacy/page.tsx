import type { Metadata } from "next";
import { notFound } from "next/navigation";
import LegalDoc from "@/app/hub/_components/LegalDoc";
import { hubUrl } from "@/lib/hub/host";
import { CURRENT, LEGAL_PATHS, LEGAL_TITLES, legalText } from "@/lib/hub/legal";

export const metadata: Metadata = {
  title: LEGAL_TITLES.privacy,
  alternates: { canonical: hubUrl(LEGAL_PATHS.privacy) },
};

export default function Page() {
  if (!legalText("privacy", CURRENT.privacy)) notFound();
  return <LegalDoc kind="privacy" version={CURRENT.privacy} />;
}
