import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createServerClient, createServiceClient } from "@/lib/supabase";
import { ADMIN_SSO_COOKIE, ADMIN_EMAIL, verifySessionCookie } from "@/lib/adminSso";
import LeadsPartnersDashboard from "./LeadsPartnersDashboard";

export default async function AdminPage() {
  const supabase = await createServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  const cookieStore = await cookies();
  const isSsoAdmin = verifySessionCookie(cookieStore.get(ADMIN_SSO_COOKIE)?.value, ADMIN_EMAIL);
  const isRealAdmin = !authError && !!user && user.email === ADMIN_EMAIL;
  if (!isRealAdmin && !isSsoAdmin) redirect("/dashboard");

  const service = createServiceClient();

  // Business leads live in Revalor Admin (/leads); only partners are left here.
  const [{ data: partners }, { data: referrals }] = await Promise.all([
    service.from("partner_applications").select("*").order("created_at", { ascending: false }).limit(1000),
    service.from("partner_referrals").select("*").order("created_at", { ascending: false }).limit(1000),
  ]);

  return <LeadsPartnersDashboard initialPartners={partners ?? []} initialReferrals={referrals ?? []} />;
}
