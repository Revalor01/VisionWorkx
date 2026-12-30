import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import PasswordCard from "./PasswordCard";

vi.mock("@/lib/modules/supabase-browser", () => ({ modulesBrowserClient: () => ({}) }));

// Before the page's script is ready a click does nothing, so the form must not
// accept typing or clicks yet (server render = that moment).
describe("password form before the page is ready", () => {
  it("has both boxes and the button disabled", () => {
    const html = renderToString(<PasswordCard />);
    const controls = html.match(/<(input|button)\b[^>]*>/g)!;
    expect(controls).toHaveLength(3);
    for (const c of controls) expect(c).toContain('disabled=""');
  });
});
