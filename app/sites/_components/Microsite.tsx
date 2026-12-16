/* eslint-disable @next/next/no-img-element -- listing images are arbitrary https URLs the owner supplies */
import type { CSSProperties } from "react";
import { HUB_NAME } from "@/lib/hub/config";
import { directionsHref, displayAddress, mailtoHref, safeHttpUrl, telHref } from "@/lib/hub/format";
import { hasHours, hoursRows } from "@/lib/hub/hours";
import { hubUrl } from "@/lib/hub/host";
import type { ParsedSection } from "@/lib/hub/sections";
import type { SiteTemplate, ThemePreset } from "@/lib/hub/templates";
import type { HubListingWithCategories } from "@/lib/hub/types";

// One component renders all three templates: the template decides section order,
// button wording, the "how it works" strip and whether hours lead the hero; the
// preset theme supplies the colours. Content is entirely the client's data.

const btnAccent = "inline-flex min-h-12 items-center justify-center rounded-full px-6 font-semibold shadow-sm transition hover:brightness-95";
const sectionTitle = "text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl";

export default function Microsite({
  listing,
  sections,
  template,
  theme,
}: {
  listing: HubListingWithCategories;
  sections: ParsedSection[];
  template: SiteTemplate;
  theme: ThemePreset;
}) {
  const tel = telHref(listing.phone);
  const directions = directionsHref(listing);
  const mailto = mailtoHref(listing.email);
  const address = displayAddress(listing);
  const hero = safeHttpUrl(listing.hero_url);
  const logo = safeHttpUrl(listing.logo_url);
  const rows = hoursRows(listing.hours);
  // Hub launch area is US Eastern; workspace time zones aren't public data.
  const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "America/New_York" }).format(new Date());
  const today = rows.find(([day]) => day === weekday);
  const vars = {
    "--brand": theme.brand,
    "--accent": theme.accent,
    "--on-accent": theme.onAccent,
    "--surface": theme.surface,
  } as CSSProperties;
  const accentStyle = { backgroundColor: "var(--accent)", color: "var(--on-accent)" };
  const cta = sections.find((s) => s.type === "cta");
  const primaryLabel = cta?.type === "cta" && cta.buttonLabel !== "Call now" ? cta.buttonLabel : template.primaryCta;
  const body = sections.filter((s) => s.type !== "cta");

  return (
    <div style={vars} className="min-h-screen bg-white text-slate-800" data-testid="microsite" data-template={template.key}>
      {/* 1. Sticky header with tap-to-call */}
      <header className="sticky top-0 z-20 text-white shadow" style={{ backgroundColor: "var(--brand)" }}>
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <a href="#top" className="flex min-w-0 items-center gap-3">
            {logo && <img src={logo} alt="" className="h-9 w-9 rounded bg-white object-contain p-0.5" />}
            <span className="truncate text-lg font-bold">{listing.business_name}</span>
          </a>
          {tel && (
            <a href={tel} className={`${btnAccent} min-h-10 px-4 text-sm`} style={accentStyle} data-testid="site-header-call">
              <span aria-hidden>📞</span>
              <span className="ml-2 hidden sm:inline">{listing.phone}</span>
              <span className="ml-2 sm:hidden">Call</span>
            </a>
          )}
        </div>
      </header>

      {/* 2. Hero */}
      <section id="top" className="relative overflow-hidden text-white" style={{ backgroundColor: "var(--brand)" }}>
        {hero && <img src={hero} alt="" className="absolute inset-0 h-full w-full object-cover opacity-35" />}
        <div className="relative mx-auto max-w-6xl px-4 py-16 sm:py-24">
          <h1 className="max-w-3xl text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">{listing.business_name}</h1>
          {listing.tagline && <p className="mt-4 max-w-2xl text-lg text-white/90 sm:text-xl">{listing.tagline}</p>}
          {template.hoursInHero && today && (
            <p className="mt-4 inline-block rounded-full bg-white/15 px-4 py-1.5 text-sm font-medium">
              Today: {today[1]}
            </p>
          )}
          <div className="mt-8 flex flex-wrap gap-3">
            {tel && (
              <a href={tel} className={btnAccent} style={accentStyle} data-testid="site-hero-call">
                {primaryLabel}
              </a>
            )}
            {directions && (
              <a href={directions} target="_blank" rel="noopener noreferrer" className={`${btnAccent} bg-white text-slate-900`}>
                Get directions
              </a>
            )}
          </div>
          {/* 5. Trust badges */}
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/90">
            {listing.veteran_owned && <li>★ Veteran-owned</li>}
            <li>✓ Locally owned</li>
            {listing.service_area.length > 0 && <li>✓ Serving {listing.service_area.slice(0, 3).join(", ")}</li>}
          </ul>
        </div>
      </section>

      {listing.about && (
        <section className="mx-auto max-w-6xl px-4 py-14">
          <h2 className={sectionTitle}>About {listing.business_name}</h2>
          <p className="mt-4 max-w-3xl whitespace-pre-line text-lg leading-relaxed text-slate-700">{listing.about}</p>
        </section>
      )}

      {body.map((s, i) => (
        <SiteSection key={i} section={s} banded={i % 2 === 0} />
      ))}

      {template.howItWorks && (
        <section className="mx-auto max-w-6xl px-4 py-14">
          <h2 className={sectionTitle}>{template.howItWorks.title}</h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-3">
            {template.howItWorks.steps.map(([title, text], i) => (
              <li key={i} className="rounded-xl border border-slate-200 p-5">
                <span className="flex h-9 w-9 items-center justify-center rounded-full font-bold" style={accentStyle}>
                  {i + 1}
                </span>
                <p className="mt-3 font-semibold text-slate-900">{title}</p>
                <p className="mt-1 text-sm text-slate-600">{text}</p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* 11. Final CTA + contact */}
      <section className="text-white" style={{ backgroundColor: "var(--brand)" }} id="contact">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 lg:grid-cols-2">
          <div>
            <h2 className="text-3xl font-bold">{cta?.type === "cta" ? cta.title : "Get in touch"}</h2>
            {cta?.type === "cta" && cta.text && <p className="mt-3 text-lg text-white/90">{cta.text}</p>}
            <div className="mt-6 flex flex-wrap gap-3">
              {tel && (
                <a href={tel} className={btnAccent} style={accentStyle}>
                  Call {listing.phone}
                </a>
              )}
              {mailto && (
                <a href={mailto} className={`${btnAccent} border border-white/60 text-white`}>
                  Email us
                </a>
              )}
            </div>
            <dl className="mt-8 space-y-3 text-white/90">
              {address && (
                <div>
                  <dt className="text-sm uppercase tracking-wide text-white/60">{listing.show_address ? "Address" : "Based in"}</dt>
                  <dd>
                    {directions ? (
                      <a href={directions} target="_blank" rel="noopener noreferrer" className="underline">
                        {address}
                      </a>
                    ) : (
                      address
                    )}
                  </dd>
                </div>
              )}
              {listing.service_area.length > 0 && (
                <div>
                  <dt className="text-sm uppercase tracking-wide text-white/60">Areas we serve</dt>
                  <dd>{listing.service_area.join(", ")}</dd>
                </div>
              )}
            </dl>
          </div>
          {hasHours(listing.hours) && (
            <div className="rounded-xl bg-white/10 p-6">
              <h3 className="text-lg font-semibold">Hours</h3>
              <table className="mt-3 w-full text-sm">
                <tbody>
                  {rows.map(([day, text]) => (
                    <tr key={day}>
                      <th scope="row" className="py-1 pr-4 text-left font-normal text-white/70">
                        {day}
                      </th>
                      <td className={text === "Closed" ? "text-white/50" : ""}>{text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* 12. Footer */}
      <footer className="bg-slate-950 text-slate-400">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm sm:flex-row sm:justify-between">
          <p>
            © {new Date().getFullYear()} {listing.business_name}
            {listing.is_sample && " · Sample site — not a real business"}
          </p>
          <p>
            Find us on{" "}
            <a href={hubUrl(`/b/${listing.slug}`)} className="text-slate-200 underline">
              {HUB_NAME}
            </a>
          </p>
        </div>
      </footer>

      {/* Phone-only sticky call bar: the conversion is always one thumb away. */}
      {tel && (
        <a href={tel} className="fixed inset-x-3 bottom-3 z-30 flex min-h-12 items-center justify-center rounded-full font-semibold shadow-lg sm:hidden" style={accentStyle}>
          📞 Call {listing.phone}
        </a>
      )}
    </div>
  );
}

function SiteSection({ section, banded }: { section: Exclude<ParsedSection, { type: "cta" }>; banded: boolean }) {
  const wrap = (children: React.ReactNode) => (
    <section style={banded ? { backgroundColor: "var(--surface)" } : undefined}>
      <div className="mx-auto max-w-6xl px-4 py-14">
        <h2 className={sectionTitle}>{section.title}</h2>
        {children}
      </div>
    </section>
  );
  switch (section.type) {
    case "services":
      return wrap(
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {section.items.map((it, i) => (
            <li key={i} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="flex items-center gap-2 font-semibold text-slate-900">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: "var(--accent)" }} aria-hidden />
                {it.name}
              </p>
              {it.description && <p className="mt-2 text-sm text-slate-600">{it.description}</p>}
            </li>
          ))}
        </ul>,
      );
    case "testimonials":
      return wrap(
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {section.items.map((it, i) => (
            <li key={i}>
              <figure className="h-full rounded-xl bg-white p-6 shadow-sm">
                <blockquote className="text-lg text-slate-800">“{it.quote}”</blockquote>
                {it.author && <figcaption className="mt-3 text-sm text-slate-500">— {it.author}</figcaption>}
              </figure>
            </li>
          ))}
        </ul>,
      );
    case "gallery":
      return wrap(
        <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {section.images.map((img, i) => (
            <li key={i}>
              <img src={img.url} alt={img.alt} loading="lazy" className="aspect-square w-full rounded-xl object-cover" />
            </li>
          ))}
        </ul>,
      );
    case "faq":
      return wrap(
        <div className="mt-6 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {section.items.map((it, i) => (
            <details key={i} className="p-5">
              <summary className="cursor-pointer font-semibold text-slate-900">{it.question}</summary>
              <p className="mt-2 text-slate-700">{it.answer}</p>
            </details>
          ))}
        </div>,
      );
  }
}
