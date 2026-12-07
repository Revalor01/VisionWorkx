import { describe, expect, it } from "vitest";
import { authErrorMessage, passwordProblem } from "./password";
import { authEmailText, verifyUrl } from "./authLinks";

describe("passwordProblem", () => {
  it("needs at least 10 characters", () => {
    expect(passwordProblem("short")).toMatch(/at least 10/);
    expect(passwordProblem("long enough pw")).toBeNull();
  });
  it("rejects only spaces and over-long passwords", () => {
    expect(passwordProblem("           ")).toMatch(/spaces/);
    expect(passwordProblem("x".repeat(73))).toMatch(/at most 72/);
  });
  it("checks the confirmation", () => {
    expect(passwordProblem("long enough pw", "long enough pX")).toMatch(/don't match/);
    expect(passwordProblem("long enough pw", "long enough pw")).toBeNull();
  });
});

describe("authErrorMessage", () => {
  it("explains a wrong password", () => {
    expect(authErrorMessage("Invalid login credentials", "sign_in")).toMatch(/don't match/);
  });
  it("explains common set-password errors", () => {
    expect(authErrorMessage("New password should be different from the old password.", "set")).toMatch(/already your password/);
    expect(authErrorMessage("Password is known to be weak and easy to guess", "set")).toMatch(/too easy/);
    expect(authErrorMessage("something else", "set")).toMatch(/couldn't save/);
  });
});

describe("auth email links", () => {
  it("sign-in links keep a safe next", () => {
    const u = new URL(verifyUrl("https://modules.revalorllc.com", "sign_in", "abc", "/workspace/acme"));
    expect(u.pathname).toBe("/workspace/auth/verify");
    expect(u.searchParams.get("kind")).toBe("sign_in");
    expect(u.searchParams.get("next")).toBe("/workspace/acme");
    expect(new URL(verifyUrl("https://x.test", "sign_in", "abc", "https://evil.example/")).searchParams.get("next")).toBe("/workspace");
  });
  it("reset links go to the set-password page", () => {
    const u = new URL(verifyUrl("https://modules.revalorllc.com", "reset", "abc", "/workspace/acme"));
    expect(u.searchParams.get("kind")).toBe("reset");
    expect(u.searchParams.get("next")).toBe("/workspace/auth/set-password");
  });
  it("emails say the link works in any browser", () => {
    expect(authEmailText("sign_in", "L").text).toContain("any browser");
    expect(authEmailText("reset", "L").subject).toMatch(/Reset/);
  });
});
