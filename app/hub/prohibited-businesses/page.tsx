import type { Metadata } from "next";
import { notFound } from "next/navigation";
import LegalDoc from "@/app/hub/_components/LegalDoc";
import { hubUrl } from "@/lib/hub/host";
import { CURRENT, LEGAL_PATHS, LEGAL_TITLES, legalText } from "@/lib/hub/legal";

export const metadata: Metadata = {
  title: LEGAL_TITLES.prohibited,
  alternates: { canonical: hubUrl(LEGAL_PATHS.prohibited) },
};

export default function Page() {
  if (!legalText("prohibited", CURRENT.prohibited)) notFound();
  return <LegalDoc kind="prohibited" version={CURRENT.prohibited} />;
}
