import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hubLinker } from "@/lib/hub/request";
import { planById } from "@/lib/hub/getListed";
import { getSignupByToken } from "@/lib/hub/signupServer";
import { checkoutConfigured } from "@/lib/hub/subscription";
import PayClient from "./PayClient";

export const metadata: Metadata = { title: "Complete your signup", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function PayPage(props: { params: Promise<{ token: string }>; searchParams: Promise<{ paid?: string }> }) {
  const { token } = await props.params;
  const { paid } = await props.searchParams;
  const s = await getSignupByToken(token);
  if (!s) notFound();
  const plan = planById(s.tier)!;
  const href = await hubLinker();
  const state = s.status === "approved" ? (paid ? "processing" : "pay") : s.status === "active" || s.status === "canceling" ? "active" : "closed";
  return (
    <PayClient
      token={token}
      state={state}
      planId={plan.id}
      billing={s.billing}
      business={s.business}
      configured={checkoutConfigured(s.tier, s.billing)}
      legal={{ terms: href("/terms"), privacy: href("/privacy"), prohibited: href("/prohibited-businesses") }}
    />
  );
}
