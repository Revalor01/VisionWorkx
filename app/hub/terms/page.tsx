import type { Metadata } from "next";
import { notFound } from "next/navigation";
import LegalDoc from "@/app/hub/_components/LegalDoc";
import { hubUrl } from "@/lib/hub/host";
import { CURRENT, LEGAL_PATHS, LEGAL_TITLES, legalText } from "@/lib/hub/legal";

export const metadata: Metadata = {
  title: LEGAL_TITLES.terms,
  alternates: { canonical: hubUrl(LEGAL_PATHS.terms) },
};

export default function Page() {
  if (!legalText("terms", CURRENT.terms)) notFound();
  return <LegalDoc kind="terms" version={CURRENT.terms} />;
}
