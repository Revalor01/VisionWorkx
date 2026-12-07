// Workspace owner passwords (shared by the browser forms and tests). Supabase Auth
// stores and checks the password itself; this is only the rule we show and enforce
// before asking it.

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 72; // bcrypt's limit in Supabase Auth

/** A plain-English problem with the password, or null when it's fine. */
export function passwordProblem(password: string, confirm?: string): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  if (!password.trim()) return "The password can't be only spaces.";
  if (confirm !== undefined && confirm !== password) return "The two passwords don't match.";
  return null;
}

/** Turns a Supabase Auth error from updateUser / signInWithPassword into words an owner can act on. */
export function authErrorMessage(message: string | undefined, during: "sign_in" | "set"): string {
  const m = (message ?? "").toLowerCase();
  if (during === "sign_in") {
    if (/invalid login|invalid credentials|invalid_grant/.test(m)) return "That email and password don't match. Try again, or use \"Forgot your password?\".";
    if (/rate|too many/.test(m)) return "Too many tries. Please wait a minute and try again.";
    return "We couldn't sign you in just now. Please try again.";
  }
  if (/same.*password|different from the old/.test(m)) return "That's already your password. Choose a different one to change it.";
  if (/weak|pwned|leaked|easy to guess/.test(m)) return "That password is too easy to guess. Try a longer one.";
  if (/reauthenticat|recent login|session/.test(m)) return "For your security, sign in again and then set your password.";
  if (/rate|too many/.test(m)) return "Too many tries. Please wait a minute and try again.";
  return "We couldn't save your password just now. Please try again.";
}
