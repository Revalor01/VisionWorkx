import Link from "next/link";
import type { Metadata } from "next";
import {
  getCategories,
  getCategoryCounts,
  getFeatured,
  searchListings,
} from "@/lib/hub/data";
import {
  HUB_DESCRIPTION,
  HUB_HERO_HEADLINE,
  HUB_HERO_SUB,
  HUB_JOIN_PATH,
  HUB_NAME,
  HUB_REGION_LINE,
} from "@/lib/hub/config";
import { categoryTone, monogram } from "@/lib/hub/design";
import { hubUrl } from "@/lib/hub/host";
import { hubLinker } from "@/lib/hub/request";
import { safeHttpUrl } from "@/lib/hub/format";
import ListingCard from "./_components/ListingCard";
import JsonLd from "./_components/JsonLd";
import { PhoneIcon, PinIcon, SearchIcon, StarIcon } from "./_components/Icons";
import { SEARCH_MAX_LENGTH } from "@/lib/hub/data";

export const metadata: Metadata = {
  alternates: { canonical: hubUrl("/") },
};

const VALUES = [
  {
    icon: <PinIcon size={22} color="#38BDF8" />,
    t: "Get discovered locally",
    d: "Show up when neighbors search your category and town.",
  },
  {
    icon: <StarIcon size={22} color="#38BDF8" />,
    t: "A professional profile",
    d: "Your services, hours, photos and story in one place.",
  },
  {
    icon: <PhoneIcon size={22} color="#38BDF8" />,
    t: "Direct contact",
    d: "Customers call or get directions in one tap, no middlemen.",
  },
];

const OWNER_STEPS = [
  {
    t: "Create your free account",
    d: "Your business name, category, area and email. No credit card.",
  },
  {
    t: "Complete your profile",
    d: "Add your description, services, hours, photos and contact details.",
  },
  {
    t: "Submit for review",
    d: "We check every listing before it goes live, then let you know.",
  },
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
  const popular = [...categories]
    .sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0))
    .slice(0, 5);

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
            target: {
              "@type": "EntryPoint",
              urlTemplate: `${hubUrl("/search")}?q={search_term_string}`,
            },
            "query-input": "required name=search_term_string",
          },
        }}
      />

      <section className="h2-hero" aria-labelledby="hub-hero-title">
        <div className="h2-wrap h2-hero-grid">
          <div>
            <p className="h2-pill">
              <PinIcon size={14} color="#38BDF8" />
              {HUB_REGION_LINE}
            </p>
            <h1 id="hub-hero-title" className="h2-h1">
              {HUB_HERO_HEADLINE}
            </h1>
            <p className="h2-lede">{HUB_HERO_SUB}</p>
            <div className="h2-cta-row">
              <Link
                href={href(HUB_JOIN_PATH)}
                className="h2-btn h2-btn-primary h2-btn-lg"
                data-testid="hub-hero-get-listed"
              >
                Get Listed FREE
              </Link>
              <a href="#discover" className="h2-btn h2-btn-ghost h2-btn-lg">
                Explore Businesses
              </a>
            </div>
            <p className="h2-fine">
              Free listing. No credit card. We review every listing before it
              goes live.
            </p>
          </div>
          <div id="discover" className="h2-search-card">
            <h2 className="h2-search-title">Find a local business</h2>
            {/* Plain GET form: service and town are searched together (the index covers name, services and town). */}
            <form
              action={href("/search")}
              method="get"
              role="search"
              className="h2-search"
            >
              <label htmlFor="hub-q">
                <span>Service or business</span>
                <span className="h2-field">
                  <SearchIcon color="#94A3B8" />
                  <input
                    id="hub-q"
                    name="q"
                    type="search"
                    maxLength={SEARCH_MAX_LENGTH}
                    placeholder="Plumber, bakery, bookkeeper…"
                  />
                </span>
              </label>
              <label htmlFor="hub-town">
                <span>Town or area</span>
                <span className="h2-field">
                  <PinIcon color="#94A3B8" />
                  <input
                    id="hub-town"
                    name="town"
                    type="text"
                    maxLength={60}
                    placeholder="Dover, Newark, Lewes…"
                  />
                </span>
              </label>
              <button type="submit" className="h2-btn h2-btn-primary">
                Search
              </button>
            </form>
            {popular.length > 0 && (
              <div className="h2-popular">
                <span>Popular:</span>
                {popular.map((c) => (
                  <Link key={c.id} href={href(`/c/${c.slug}`)}>
                    {c.name}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="h2-values" aria-label="What a Hub listing gives you">
        <ul className="h2-wrap h2-values-grid">
          {VALUES.map((v) => (
            <li key={v.t}>
              <span className="h2-icon">{v.icon}</span>
              <span>
                <strong>{v.t}</strong>
                <span>{v.d}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section
        id="categories"
        className="h2-section"
        aria-labelledby="hub-categories"
      >
        <div className="h2-wrap">
          <div className="h2-head">
            <div>
              <p className="h2-kicker">Discover</p>
              <h2 id="hub-categories" className="h2-h2">
                Browse by category
              </h2>
              <p className="h2-sub">
                {categories.length} categories of local pros, shops and
                services.
              </p>
            </div>
            <Link href={href("/search")} className="h2-more">
              Browse all businesses →
            </Link>
          </div>
          <ul className="h2-cats" data-testid="hub-categories">
            {categories.map((c, i) => {
              const tone = categoryTone(i);
              const n = counts[c.id] ?? 0;
              return (
                <li key={c.id}>
                  <Link href={href(`/c/${c.slug}`)} className="h2-cat">
                    <span
                      className="h2-cat-mono"
                      style={{ background: tone.tint, color: tone.ink }}
                      aria-hidden
                    >
                      {monogram(c.name)}
                    </span>
                    <span>
                      <strong>{c.name}</strong>
                      <span className={n ? "n" : "n empty"}>
                        {n ? `${n} listed` : "Be the first to list"}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {featured.length > 0 && (
        <section
          id="featured"
          className="h2-section h2-alt"
          aria-labelledby="hub-featured"
        >
          <div className="h2-wrap">
            <div className="h2-head">
              <div>
                <p className="h2-kicker">Featured</p>
                <h2 id="hub-featured" className="h2-h2">
                  Featured local businesses
                </h2>
                <p className="h2-sub">
                  Featured placements are chosen by Revalor.
                </p>
              </div>
              {featured.some((l) => l.is_sample) && (
                <span className="h2-note">
                  Includes sample listings, which are examples, not real
                  businesses
                </span>
              )}
            </div>
            <ul className="hub-cards">
              {featured.map((l) => (
                <li key={l.workspace_id}>
                  <ListingCard
                    listing={l}
                    href={href(`/b/${l.slug}`)}
                    highlight="Featured"
                  />
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section
        id="veteran"
        className="h2-section"
        aria-labelledby="hub-veteran"
      >
        <div className="h2-wrap h2-vet">
          <div>
            <span className="h2-vet-icon">
              <StarIcon size={26} color="#08111F" />
            </span>
            <h2 id="hub-veteran" className="h2-h2">
              Support veteran-owned businesses
            </h2>
            <p className="h2-sub" style={{ maxWidth: 440 }}>
              Local companies run by people who served. Look for the star on any
              listing.
            </p>
            <Link
              href={`${href("/search")}?veteran=1`}
              className="h2-btn h2-btn-ghost"
              style={{ marginTop: 24 }}
            >
              See all veteran-owned →
            </Link>
          </div>
          {moreVeteran.length > 0 && (
            <ul className="h2-vet-list">
              {moreVeteran.map((l) => {
                const logo = safeHttpUrl(l.logo_url);
                return (
                  <li key={l.workspace_id}>
                    <Link href={href(`/b/${l.slug}`)} className="h2-vet-card">
                      <span className="m">
                        {logo ? (
                          // eslint-disable-next-line @next/next/no-img-element -- owner-supplied https URL
                          <img
                            src={logo}
                            alt=""
                            width={52}
                            height={52}
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "contain",
                              background: "#fff",
                            }}
                          />
                        ) : (
                          monogram(l.business_name)
                        )}
                      </span>
                      <span>
                        <strong>{l.business_name}</strong>
                        {l.tagline && <span className="d">{l.tagline}</span>}
                        <span className="c">
                          {[l.categories[0]?.name, l.city]
                            .filter(Boolean)
                            .join(" · ")}
                          {l.is_sample ? " · Sample" : ""}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <section
        id="how-it-works"
        className="h2-section h2-alt"
        aria-labelledby="hub-steps"
      >
        <div className="h2-wrap">
          <p className="h2-kicker" style={{ textAlign: "center" }}>
            For business owners
          </p>
          <h2 id="hub-steps" className="h2-h2" style={{ textAlign: "center" }}>
            Get listed in three steps
          </h2>
          <ol className="h2-steps">
            {OWNER_STEPS.map((s, i) => (
              <li key={s.t}>
                <span className="n">{i + 1}</span>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="owners" className="h2-section">
        <div className="h2-wrap">
          <div className="h2-panel">
            <div>
              <h2 className="h2-h2">Put your business on the map.</h2>
              <p className="h2-sub">
                A free Hub listing gives local customers your services, hours
                and a one-tap way to call or find you.
              </p>
            </div>
            <div className="h2-cta-row">
              <Link
                href={href(HUB_JOIN_PATH)}
                className="h2-btn h2-btn-primary h2-btn-lg"
              >
                Get Listed FREE
              </Link>
              <Link
                href={href("/pricing")}
                className="h2-btn h2-btn-ghost h2-btn-lg"
              >
                See plans &amp; pricing
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
