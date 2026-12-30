import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("@/app/hub/get-listed/actions", () => ({ submitEnquiry: vi.fn() }));
import GetListedClient from "@/app/hub/get-listed/GetListedClient";
import Testimonials from "@/app/hub/get-listed/Testimonials";
import { TESTIMONIALS, visibleTestimonials } from "./testimonials";

const legal = { terms: "/terms", privacy: "/privacy", prohibited: "/prohibited" };
const html = renderToStaticMarkup(<GetListedClient joinHref="/join" directoryHref="/" compareHref="/c" legal={legal} />);
const quote = { quote: "Customers found us.", name: "Sample Person", business: "Sample Business" };

describe("get-listed proof", () => {
  it("shows the Chamber membership and the anonymous community figures", () => {
    expect(html).toContain("New Castle County Chamber of Commerce");
    expect(html).toContain("Powering a private community directory — 14 members, 10 business listings");
    expect(html).not.toMatch(/christian|hub\.revalorllc/i);
  });
  it("puts the bold paid-plan promise above the plan cards", () => {
    const promise = html.indexOf("<strong>Paid plans: Nothing charged today. Pay by emailed link before we build. 48h pre-build cancellation.</strong>");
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
    expect(out).toContain("Sample Person, Sample Business");
  });
  it("shows the section on the page only when there is an approved quote", () => {
    expect(html.includes('data-testid="gl-quotes"')).toBe(visibleTestimonials(TESTIMONIALS).length > 0);
  });
});
