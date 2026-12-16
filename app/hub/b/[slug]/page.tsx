/* eslint-disable @next/next/no-img-element -- listing images are arbitrary https URLs the owner supplies */
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getListing, getSections } from "@/lib/hub/data";
import { HUB_NAME } from "@/lib/hub/config";
import { directionsHref, displayAddress, displayHost, mailtoHref, safeHttpUrl, telHref } from "@/lib/hub/format";
import { hasHours, hoursRows } from "@/lib/hub/hours";
import { breadcrumbJsonLd, localBusinessJsonLd } from "@/lib/hub/jsonld";
import { hubUrl } from "@/lib/hub/host";
import { hubLinker } from "@/lib/hub/request";
import { sectionsFor, type ParsedSection } from "@/lib/hub/sections";
import { can } from "@/lib/hub/tiers";
import { siteOrigin } from "@/lib/hub/sites";
import JsonLd from "../../_components/JsonLd";
import { SampleBadge, VeteranBadge } from "../../_components/Badges";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const listing = await getListing((await params).slug);
  if (!listing) notFound();
  const where = displayAddress({ ...listing, show_address: false });
  const title = [listing.business_name, listing.categories[0]?.name, where].filter(Boolean).join(" · ");
  const description = (listing.tagline || listing.about || `${listing.business_name} on ${HUB_NAME}.`).slice(0, 160);
  const url = hubUrl(`/b/${listing.slug}`);
  const image = safeHttpUrl(listing.hero_url) ?? safeHttpUrl(listing.logo_url);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "profile", images: image ? [{ url: image }] : [] },
    // Sample listings demonstrate the Hub; they aren't real businesses, so keep them out of search engines.
    robots: listing.is_sample ? { index: false, follow: true } : undefined,
  };
}

export default async function HubProfilePage({ params }: Props) {
  const slug = (await params).slug;
  const [listing, href] = await Promise.all([getListing(slug), hubLinker()]);
  if (!listing) notFound();
  const sections = sectionsFor(listing.tier, await getSections(listing.workspace_id));

  const url = hubUrl(`/b/${listing.slug}`);
  const primary = listing.categories[0];
  const tel = can(listing, "click_actions") ? telHref(listing.phone) : null;
  const directions = can(listing, "click_actions") ? directionsHref(listing) : null;
  // Microsite/Pro clients get their Revalor microsite as "the website"; others link out.
  const website =
    listing.subdomain && can(listing, "microsite") ? siteOrigin(listing.subdomain) : safeHttpUrl(listing.website_url);
  const mailto = mailtoHref(listing.email);
  const address = displayAddress(listing);
  const hero = safeHttpUrl(listing.hero_url);
  const logo = safeHttpUrl(listing.logo_url);

  const crumbs = [{ name: HUB_NAME, url: hubUrl("/") }];
  if (primary) crumbs.push({ name: primary.name, url: hubUrl(`/c/${primary.slug}`) });
  crumbs.push({ name: listing.business_name, url });

  return (
    <article>
      <JsonLd data={localBusinessJsonLd(listing, listing.categories, url)} />
      <JsonLd data={breadcrumbJsonLd(crumbs)} />

      <header className="relative bg-navy-dark text-white">
        {hero && <img src={hero} alt="" className="absolute inset-0 h-full w-full object-cover opacity-30" />}
        <div className="relative mx-auto max-w-5xl px-4 py-10 sm:py-14">
          <nav aria-label="Breadcrumb" className="text-sm text-blue-100">
            <Link href={href("/")} className="hover:text-white">
              Hub
            </Link>
            {primary && (
              <>
                {" / "}
                <Link href={href(`/c/${primary.slug}`)} className="hover:text-white">
                  {primary.name}
                </Link>
              </>
            )}
          </nav>
          <div className="mt-4 flex items-center gap-4">
            {logo && <img src={logo} alt={`${listing.business_name} logo`} className="h-16 w-16 rounded-lg bg-white object-contain p-1" />}
            <div>
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{listing.business_name}</h1>
              {listing.tagline && <p className="mt-1 text-lg text-blue-100">{listing.tagline}</p>}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {listing.veteran_owned && <VeteranBadge />}
            {listing.is_sample && <SampleBadge />}
          </div>
          <div className="mt-6 flex flex-wrap gap-3" data-testid="hub-actions">
            {tel && (
              <a href={tel} className="rounded-lg bg-amber-500 px-5 py-2.5 font-semibold text-slate-900 hover:bg-amber-400">
                Call {listing.phone}
              </a>
            )}
            {directions && (
              <a
                href={directions}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg bg-white px-5 py-2.5 font-semibold text-navy-dark hover:bg-blue-50"
              >
                Get directions
              </a>
            )}
            {website && (
              <a
                href={website}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="rounded-lg border border-white/60 px-5 py-2.5 font-semibold text-white hover:bg-white/10"
              >
                Visit {displayHost(website)}
              </a>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 lg:grid-cols-3">
        <div className="space-y-10 lg:col-span-2">
          {listing.about && (
            <section>
              <h2 className="text-xl font-semibold text-navy-dark">About</h2>
              <p className="mt-3 whitespace-pre-line leading-relaxed text-slate-700">{listing.about}</p>
            </section>
          )}
          {sections.map((s, i) => (
            <Section key={i} section={s} tel={tel} />
          ))}
        </div>

        <aside className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-navy-dark">Contact</h2>
            <dl className="mt-3 space-y-2 text-sm">
              {listing.phone && (
                <div>
                  <dt className="text-slate-500">Phone</dt>
                  <dd>{tel ? <a href={tel} className="text-navy hover:underline">{listing.phone}</a> : listing.phone}</dd>
                </div>
              )}
              {mailto && (
                <div>
                  <dt className="text-slate-500">Email</dt>
                  <dd>
                    <a href={mailto} className="break-all text-navy hover:underline">
                      {listing.email}
                    </a>
                  </dd>
                </div>
              )}
              {address && (
                <div>
                  <dt className="text-slate-500">{listing.show_address ? "Address" : "Based in"}</dt>
                  <dd>{address}</dd>
                </div>
              )}
              {listing.service_area.length > 0 && (
                <div>
                  <dt className="text-slate-500">Serves</dt>
                  <dd>{listing.service_area.join(", ")}</dd>
                </div>
              )}
            </dl>
          </div>

          {hasHours(listing.hours) && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="font-semibold text-navy-dark">Hours</h2>
              <table className="mt-3 w-full text-sm">
                <tbody>
                  {hoursRows(listing.hours).map(([day, text]) => (
                    <tr key={day}>
                      <th scope="row" className="py-0.5 pr-3 text-left font-normal text-slate-500">
                        {day}
                      </th>
                      <td className={text === "Closed" ? "text-slate-400" : "text-slate-800"}>{text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {listing.categories.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="font-semibold text-navy-dark">Categories</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {listing.categories.map((c) => (
                  <li key={c.id}>
                    <Link href={href(`/c/${c.slug}`)} className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-700 hover:bg-slate-200">
                      {c.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </article>
  );
}

function Section({ section, tel }: { section: ParsedSection; tel: string | null }) {
  const heading = <h2 className="text-xl font-semibold text-navy-dark">{section.title}</h2>;
  switch (section.type) {
    case "services":
      return (
        <section>
          {heading}
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {section.items.map((it, i) => (
              <li key={i} className="rounded-lg border border-slate-200 bg-white p-4">
                <p className="font-medium text-slate-900">{it.name}</p>
                {it.description && <p className="mt-1 text-sm text-slate-600">{it.description}</p>}
              </li>
            ))}
          </ul>
        </section>
      );
    case "faq":
      return (
        <section>
          {heading}
          <div className="mt-4 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
            {section.items.map((it, i) => (
              <details key={i} className="group p-4">
                <summary className="cursor-pointer font-medium text-slate-900">{it.question}</summary>
                <p className="mt-2 text-slate-700">{it.answer}</p>
              </details>
            ))}
          </div>
        </section>
      );
    case "testimonials":
      return (
        <section>
          {heading}
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {section.items.map((it, i) => (
              <li key={i}>
                <figure className="h-full rounded-lg border border-slate-200 bg-white p-4">
                  <blockquote className="text-slate-700">“{it.quote}”</blockquote>
                  {it.author && <figcaption className="mt-2 text-sm text-slate-500">— {it.author}</figcaption>}
                </figure>
              </li>
            ))}
          </ul>
        </section>
      );
    case "gallery":
      return (
        <section>
          {heading}
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {section.images.map((img, i) => (
              <li key={i}>
                <img src={img.url} alt={img.alt} loading="lazy" className="aspect-square w-full rounded-lg object-cover" />
              </li>
            ))}
          </ul>
        </section>
      );
    case "cta":
      return (
        <section className="rounded-xl bg-navy-dark p-6 text-white">
          <h2 className="text-xl font-semibold">{section.title}</h2>
          {section.text && <p className="mt-2 text-blue-100">{section.text}</p>}
          {tel && (
            <a href={tel} className="mt-4 inline-block rounded-lg bg-amber-500 px-5 py-2.5 font-semibold text-slate-900 hover:bg-amber-400">
              {section.buttonLabel}
            </a>
          )}
        </section>
      );
  }
}
