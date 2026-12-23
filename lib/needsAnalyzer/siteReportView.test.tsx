import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SiteReportView } from "../../app/admin/needs-analyzer/SiteReportView";
import type { SiteCheck } from "./siteChecks";
import { analyzeSite } from "./siteDetect";

const report = analyzeSite("old.example", [{ url: "https://old.example/", finalUrl: "https://old.example/", status: 200, ms: 100, html: "<h1>Old</h1>", truncated: false }]);
const check: SiteCheck = {
  id: "1",
  url: "old.example",
  finalUrl: report.finalUrl,
  assessmentId: null,
  report,
  pagespeed: { strategy: "mobile", scores: { performance: 90, accessibility: 90, seo: 100, bestPractices: 90 }, metrics: { lcpMs: null, cls: null, tbtMs: null } },
  aiReview: null,
  proposalIssues: [],
  createdAt: "2026-10-01T00:00:00Z",
};
const render = (c: SiteCheck) =>
  renderToStaticMarkup(createElement(SiteReportView, { check: c, setCheck: () => {}, moduleNames: {}, modules: [], currency: "$", canTickForProposal: false }));

describe("saved checks", () => {
  it("an old one without SEO results still renders", () => {
    // Shape of a report saved before the SEO section (and before install / hosting).
    const old: Partial<typeof report> = { ...report };
    delete old.seo;
    delete old.modulesInstall;
    delete old.frameworks;
    delete old.hosting;
    const html = render({ ...check, report: old as SiteCheck["report"] });
    expect(html).toContain("Run the check again");
    expect(html).toContain("1 page read");
    expect(html).toContain("Technical SEO basics (Google)");
  });

  it("a new one shows the SEO section", () => {
    expect(render(check)).toContain("SEO opportunities");
  });
});
