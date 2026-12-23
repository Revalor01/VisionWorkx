import { money } from "@/lib/needsAnalyzer/format";
import { topFixes, type SeoFinding, type SeoReport, type SeoStatus } from "@/lib/needsAnalyzer/seo";
import type { CatalogModule } from "@/lib/needsAnalyzer/types";
import { Badge, CARD, Stat, type Tone } from "./ui";

// The "SEO opportunities" section of a website check. Also the only part of a
// check shown in Client mode, so it takes prices from the catalog and nothing
// else: never hours, cost or margin.

export type PricedModule = Pick<CatalogModule, "id" | "name" | "setup" | "monthly" | "active">;

const STATUS: Record<SeoStatus, [label: string, tone: Tone]> = { fail: ["fail", "bad"], unknown: ["unknown", "warn"], pass: ["pass", "ok"], na: ["not applicable", "plain"] };
const ORDER: Record<SeoStatus, number> = { fail: 0, unknown: 1, pass: 2, na: 3 };
const scoreTone = (n: number | null) => (n === null ? "" : n >= 90 ? "!text-emerald-700" : n >= 50 ? "!text-amber-700" : "!text-red-700");

export function SeoOpportunities({ seo, modules, currency, site }: { seo: SeoReport; modules: PricedModule[]; currency: string; site?: string }) {
  const m = (n: number) => money(currency, n);
  const byId = new Map(modules.filter((x) => x.active !== false).map((x) => [x.id, x]));
  const picks = seo.modules.flatMap((s) => {
    const mod = byId.get(s.moduleId);
    return mod ? [{ ...s, mod }] : [];
  });
  const included = picks.filter((p) => !p.optional);
  const setup = included.reduce((t, p) => t + (Number(p.mod.setup) || 0), 0);
  const monthly = included.reduce((t, p) => t + (Number(p.mod.monthly) || 0), 0);
  const price = (mod: PricedModule) => [mod.setup ? `${m(mod.setup)} setup` : "", mod.monthly ? `${m(mod.monthly)}/month` : ""].filter(Boolean).join(" + ") || "Included";
  const top = topFixes(seo);

  return (
    <div className={CARD}>
      <h2 className="text-lg font-bold text-zinc-900">SEO opportunities</h2>
      <p className="mb-3 text-sm text-zinc-500">
        {site && <>{site.replace(/^https?:\/\//, "").replace(/\/$/, "")} · </>}
        {seo.pagesRead} of {seo.pagesAttempted} pages read{seo.overall !== null && <> · Overall {seo.overall}/100</>}. These are website checks, not a measure of search rankings.
      </p>

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        {seo.areas.map((a) => (
          <Stat key={a.key} label={a.name} value={a.score ?? (a.applicable ? "Unknown" : "N/A")} valueClass={scoreTone(a.score)} />
        ))}
      </div>

      <h3 className="mb-1 font-semibold text-zinc-900">Top fixes</h3>
      {top.length ? (
        <ol className="mb-4 list-decimal pl-5 text-sm text-zinc-700">
          {top.map((f) => (
            <li key={f.id} className="py-0.5">
              <span className="font-medium text-zinc-900">{f.title}:</span> {f.fix}
            </li>
          ))}
        </ol>
      ) : (
        <p className="mb-4 text-sm text-zinc-500">No failures found.</p>
      )}

      <h3 className="mb-1 font-semibold text-zinc-900">Recommended modules</h3>
      {picks.length ? (
        <>
          <ul className="divide-y divide-zinc-100">
            {picks.map((p) => (
              <li key={p.moduleId} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm">
                <span>
                  <span className="font-medium text-zinc-900">{p.mod.name}</span> {p.optional && <Badge>optional add-on</Badge>}
                  <span className="block text-zinc-500">{p.reason}</span>
                </span>
                <span className="whitespace-nowrap font-medium text-zinc-900">{price(p.mod)}</span>
              </li>
            ))}
          </ul>
          <p className="border-t border-zinc-200 pt-2 text-right text-sm font-bold text-zinc-900">
            Total: {m(setup)} setup{monthly ? ` + ${m(monthly)}/month` : ""}
            {picks.length > included.length && <span className="block text-xs font-normal text-zinc-500">Optional add-ons aren&apos;t included.</span>}
          </p>
        </>
      ) : (
        <p className="text-sm text-zinc-500">Nothing to recommend from these results.</p>
      )}

      <h3 className="mb-1 mt-4 font-semibold text-zinc-900">All findings</h3>
      <div className="grid gap-x-6 lg:grid-cols-2">
        {seo.areas.map((a) => (
          <section key={a.key} className="mb-3">
            <h4 className="border-b border-zinc-200 py-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">{a.name}</h4>
            <ul className="divide-y divide-zinc-100">
              {seo.findings
                .filter((f) => f.area === a.key)
                .sort((x, y) => ORDER[x.status] - ORDER[y.status])
                .map((f) => (
                  <Finding key={f.id} f={f} moduleName={f.moduleId ? byId.get(f.moduleId)?.name : undefined} />
                ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function Finding({ f, moduleName }: { f: SeoFinding; moduleName?: string }) {
  const [label, tone] = STATUS[f.status];
  return (
    <li className="py-2 text-sm">
      <span className="font-medium text-zinc-900">{f.title}</span> <Badge tone={tone}>{label}</Badge>
      {f.status === "fail" && <span className="ml-1 text-xs text-zinc-500">{f.severity} severity</span>}
      <span className="block break-words text-zinc-600">{f.evidence}</span>
      {f.status === "fail" && (
        <>
          <span className="block text-zinc-500">{f.impact}</span>
          <span className="block text-zinc-700">
            Fix: {f.fix}
            {moduleName && <> ({moduleName})</>}
          </span>
        </>
      )}
      {f.url && (
        <a href={f.url} target="_blank" rel="noopener noreferrer" className="block break-all text-xs text-zinc-400 hover:underline">
          {f.url}
        </a>
      )}
    </li>
  );
}
