import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("@/app/hub/get-listed/actions", () => ({ submitEnquiry: vi.fn() }));
import GetListedClient from "@/app/hub/get-listed/GetListedClient";
import Testimonials from "@/app/hub/get-listed/Testimonials";
import { TESTIMONIALS, visibleTestimonials } from "./testimonials";

const legal = { terms: "/terms", privacy: "/privacy", prohibited: "/prohibited" };
const html = renderToStaticMarkup(<GetListedClient joinHref="/join" directoryHref="/" compareHref="/c" legal={legal} />);
const quote = { quote: "Customers found us.", name: "Sample Person", date: "January 1, 2027" };

describe("get-listed proof", () => {
  it("shows the Chamber membership and the anonymous community figures", () => {
    expect(html).toContain("New Castle County Chamber of Commerce");
    expect(html).toContain("Powering a private community directory — 14 members, 10 business listings");
    expect(html).not.toMatch(/christian|hub\.revalorllc/i);
  });
  it("puts the bold paid-plan promise above the plan cards", () => {
    const promise = html.indexOf("<strong>Paid plans: Nothing charged today. Pay by emailed link before we build. Cancel within 48 hours of signing up, before we build, for a full refund.</strong>");
    expect(promise).toBeGreaterThan(-1);
    expect(promise).toBeLessThan(html.indexOf('data-testid="plan-listing"'));
  });
});

describe("testimonials", () => {
  it("shows only quotes marked approved", () => {
    expect(visibleTestimonials([{ ...quote, approved: false }])).toEqual([]);
    expect(visibleTestimonials([{ ...quote, approved: true }])).toHaveLength(1);
  });
  it("renders nothing until a quote is approved", () => {
    expect(renderToStaticMarkup(<Testimonials items={[{ ...quote, approved: false }]} />)).toBe("");
  });
  it("renders an approved quote with who said it", () => {
    const out = renderToStaticMarkup(<Testimonials items={[{ ...quote, approved: true }]} />);
    expect(out).toContain("Customers found us.");
    expect(out).toContain("Sample Person · January 1, 2027");
  });
  it("shows the three published reviews, word for word, with five stars each", () => {
    expect(visibleTestimonials(TESTIMONIALS).map((t) => [t.name, t.date])).toEqual([
      ["Derek W.", "December 15, 2026"],
      ["Juan J.", "November 26, 2026"],
      ["Mark McDonald", "November 26, 2026"],
    ]);
    expect(TESTIMONIALS[0].quote).toContain("worked with me thru every iteration of the design process");
    expect(TESTIMONIALS[1].quote).toContain("thank you Revalor consulting!");
    expect(TESTIMONIALS[2].quote).toContain("They built an interface linking all of them.");
    expect(html.match(/aria-label="5 out of 5 stars"/g)).toHaveLength(3);
  });
  it("puts the reviews with the proof, above the plan cards", () => {
    const at = html.indexOf('data-testid="gl-quotes"');
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(html.indexOf('data-testid="plan-listing"'));
  });
});
