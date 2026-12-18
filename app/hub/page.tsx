import Link from "next/link";
import type { Metadata } from "next";
import { getCategories, getCategoryCounts, getFeatured, searchListings } from "@/lib/hub/data";
import { HUB_DESCRIPTION, HUB_NAME, HUB_REGION_LINE, HUB_TAGLINE } from "@/lib/hub/config";
import { categoryTone, monogram } from "@/lib/hub/design";
import { hubUrl } from "@/lib/hub/host";
import { hubLinker } from "@/lib/hub/request";
import { safeHttpUrl } from "@/lib/hub/format";
import ListingCard from "./_components/ListingCard";
import JsonLd from "./_components/JsonLd";
import HeroArt from "./_components/HeroArt";
import { PhoneIcon, PinIcon, SearchIcon, StarIcon } from "./_components/Icons";
import { SEARCH_MAX_LENGTH } from "@/lib/hub/data";

export const metadata: Metadata = {
  alternates: { canonical: hubUrl("/") },
};

const STEPS = [
  { n: "1", t: "Search or browse", d: "Type a service or town, or pick a category." },
  { n: "2", t: "Compare local pros", d: "See what each business does and where they work." },
  { n: "3", t: "Call or get directions", d: "Reach them in one tap — no forms, no middlemen." },
];

export default async function HubHome() {
  const href = await hubLinker();
  const [categories, counts, featured, veteran] = await Promise.all([
    getCategories(),
    getCategoryCounts(),
    getFeatured(6),
    searchListings({ veteranOnly: true, limit: 6 }),
  ]);
  const moreVeteran = veteran.slice(0, 4);
  // "Popular": the categories with the most listings (falls back to the first few).
  const popular = [...categories].sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0)).slice(0, 5);

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: HUB_NAME,
          url: hubUrl("/"),
          description: HUB_DESCRIPTION,
          potentialAction: {
            "@type": "SearchAction",
            target: { "@type": "EntryPoint", urlTemplate: `${hubUrl("/search")}?q={search_term_string}` },
            "query-input": "required name=search_term_string",
          },
        }}
      />

      <section className="hub-hero">
        <div className="hub-hero-grid">
          <div className="hub-hero-copy">
            <p className="hub-pill">
              <PinIcon size={14} color="#f0a37a" />
              {HUB_REGION_LINE}
            </p>
            <h1 className="hub-h1">{HUB_TAGLINE}</h1>
            <p className="hub-hero-sub">Browse by category, search by service or town, and call or get directions in one tap.</p>
            {/* Plain GET form: service and town are searched together (the index covers name, services and town). */}
            <form action={href("/search")} method="get" role="search" className="hub-search">
              <label htmlFor="hub-q">
                <SearchIcon />
                <span className="hub-sr">Service or business</span>
                <input id="hub-q" name="q" type="search" maxLength={SEARCH_MAX_LENGTH} placeholder="Plumber, bakery, bookkeeper…" />
              </label>
              <label htmlFor="hub-town">
                <PinIcon />
                <span className="hub-sr">Town</span>
                <input id="hub-town" name="town" type="text" maxLength={60} placeholder="Town" />
              </label>
              <button type="submit">Search</button>
            </form>
            {popular.length > 0 && (
              <div className="hub-popular">
                <span>Popular:</span>
                {popular.map((c) => (
                  <Link key={c.id} href={href(`/c/${c.slug}`)}>
                    {c.name}
                  </Link>
                ))}
              </div>
            )}
          </div>
          <div className="hub-hero-art">
            <HeroArt />
          </div>
        </div>
      </section>

      <section className="hub-trust" aria-label="Why use the Hub">
        <div className="hub-trust-grid">
          {[
            { icon: <PinIcon size={22} color="#f0a37a" />, t: "Truly local", d: "Businesses from your own towns" },
            { icon: <PhoneIcon />, t: "Call or get directions", d: "One tap, straight to the business" },
            { icon: <StarIcon />, t: "Veteran-owned spotlight", d: "Find and support those who served" },
          ].map((i) => (
            <div key={i.t} className="hub-trust-item">
              <span className="hub-trust-icon">{i.icon}</span>
              <div>
                <strong>{i.t}</strong>
                <span className="t">{i.d}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section id="categories" className="hub-section" aria-labelledby="hub-categories" style={{ paddingTop: 88 }}>
        <div className="hub-wrap">
          <div className="hub-section-head">
            <div>
              <h2 id="hub-categories" className="hub-h2">
                Browse by category
              </h2>
              <p className="hub-sub">{categories.length} categories of local pros, shops and services.</p>
            </div>
            <Link href={href("/search")} style={{ fontWeight: 600, color: "#b8572a" }}>
              Browse all businesses →
            </Link>
          </div>
          <ul className="hub-cats" data-testid="hub-categories">
            {categories.map((c, i) => {
              const tone = categoryTone(i);
              const n = counts[c.id] ?? 0;
              return (
                <li key={c.id}>
                  <Link href={href(`/c/${c.slug}`)} className="hub-cat">
                    <span className="hub-cat-mono" style={{ background: tone.tint, color: tone.ink }} aria-hidden>
                      {monogram(c.name)}
                    </span>
                    <span>
                      <strong>{c.name}</strong>
                      <span className={`n${n ? "" : " empty"}`}>{n ? `${n} listed` : "Be the first to list"}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {featured.length > 0 && (
        <section id="featured" className="hub-section" aria-labelledby="hub-featured" style={{ background: "#f6f3ee" }}>
          <div className="hub-wrap">
            <div className="hub-section-head">
              <div>
                <h2 id="hub-featured" className="hub-h2">
                  Featured businesses
                </h2>
                <p className="hub-sub">Local pros, ready to help this week.</p>
              </div>
              {featured.some((l) => l.is_sample) && <span className="hub-note">Sample listings shown</span>}
            </div>
            <ul className="hub-cards">
              {featured.map((l) => (
                <li key={l.workspace_id}>
                  <ListingCard listing={l} href={href(`/b/${l.slug}`)} highlight="Featured" />
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section id="veteran" className="hub-vet" aria-labelledby="hub-veteran">
        <div className="hub-vet-grid">
          <div>
            <span className="hub-vet-icon">
              <StarIcon size={28} color="#fff" />
            </span>
            <h2 id="hub-veteran">Support veteran-owned businesses</h2>
            <p style={{ margin: "18px 0 28px", color: "#c3cde3", fontSize: 18, maxWidth: 440 }}>
              Local companies run by people who served. Look for the star on any listing.
            </p>
            <Link href={`${href("/search")}?veteran=1`} className="hub-btn hub-btn-white hub-btn-pill" style={{ minHeight: 48 }}>
              See all veteran-owned →
            </Link>
          </div>
          {moreVeteran.length > 0 && (
            <ul className="hub-vet-list">
              {moreVeteran.map((l) => {
                const logo = safeHttpUrl(l.logo_url);
                return (
                  <li key={l.workspace_id}>
                    <Link href={href(`/b/${l.slug}`)} className="hub-vet-card">
                      <span className="m">
                        {logo ? (
                          // eslint-disable-next-line @next/next/no-img-element -- owner-supplied https URL
                          <img src={logo} alt="" style={{ width: "100%", height: "100%", objectFit: "contain", background: "#fff" }} />
                        ) : (
                          monogram(l.business_name)
                        )}
                      </span>
                      <span>
                        <strong>{l.business_name}</strong>
                        {l.tagline && <span className="d">{l.tagline}</span>}
                        <span className="c">{[l.categories[0]?.name, l.city].filter(Boolean).join(" · ")}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <section className="hub-section" aria-labelledby="hub-steps" style={{ paddingTop: 88, paddingBottom: 88 }}>
        <div className="hub-wrap">
          <h2 id="hub-steps" className="hub-h2" style={{ textAlign: "center", marginBottom: 40 }}>
            Help is three taps away
          </h2>
          <div className="hub-steps">
            {STEPS.map((s) => (
              <div key={s.n} className="hub-step">
                <span className="n">{s.n}</span>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="owners" className="hub-pad" style={{ paddingBottom: 88 }}>
        <div className="hub-owners">
          <div>
            <h2>Own a local business?</h2>
            <p>Put your business in front of neighbors searching for exactly what you do.</p>
          </div>
          <Link href={href("/get-listed")} className="hub-btn hub-btn-pill btn">
            Get your business listed
          </Link>
          <Link href={href("/microsite-vs-website")} className="hub-btn hub-btn-outline-light hub-btn-pill">
            Microsite vs full website
          </Link>
        </div>
      </section>
    </>
  );
}
