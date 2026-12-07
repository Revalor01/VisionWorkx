import type { Metadata } from "next";
import { redirect } from "next/navigation";
import PasswordCard from "@/components/modules/PasswordCard";
import { modulesConfigured, modulesServerClient } from "@/lib/modules/supabase";

// Where a password-reset link lands (after /api/workspace/auth/verify signed the
// owner in). Signed-out visitors are sent to sign in.

export const metadata: Metadata = { title: "Choose a password — VisionWorkx workspace", robots: { index: false } };

export default async function SetPasswordPage() {
  if (!modulesConfigured()) redirect("/workspace/login");
  const supabase = await modulesServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/workspace/login?next=/workspace/auth/set-password");
  return (
    <main className="min-h-screen bg-gray-50 px-4 py-16">
      <div className="mx-auto max-w-lg">
        <p className="mb-4 text-sm text-gray-600">
          Signed in as <strong>{user.email}</strong>.
        </p>
        <PasswordCard
          title="Choose a new password"
          intro="You'll use this with your email to sign in from now on."
          done="Password saved. Taking you to your workspace…"
          afterSave="/workspace"
        />
      </div>
    </main>
  );
}
