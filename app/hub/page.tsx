import Link from "next/link";
import type { Metadata } from "next";
import { getCategories, getCategoryCounts, getFeatured, searchListings } from "@/lib/hub/data";
import { HUB_DESCRIPTION, HUB_NAME, HUB_TAGLINE } from "@/lib/hub/config";
import { hubUrl } from "@/lib/hub/host";
import { hubLinker } from "@/lib/hub/request";
import ListingCard from "./_components/ListingCard";
import SearchForm from "./_components/SearchForm";
import JsonLd from "./_components/JsonLd";

export const metadata: Metadata = {
  alternates: { canonical: hubUrl("/") },
};

export default async function HubHome() {
  const href = await hubLinker();
  const [categories, counts, featured, veteran] = await Promise.all([
    getCategories(),
    getCategoryCounts(),
    getFeatured(6),
    searchListings({ veteranOnly: true, limit: 6 }),
  ]);
  const featuredIds = new Set(featured.map((l) => l.workspace_id));
  const moreVeteran = veteran.filter((l) => !featuredIds.has(l.workspace_id));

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
      <section className="bg-gradient-to-b from-navy-dark to-navy text-white">
        <div className="mx-auto max-w-4xl px-4 py-14 text-center sm:py-20">
          <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">{HUB_TAGLINE}</h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-blue-100">
            Browse local businesses by category, search by service or town, and call or get directions in one tap.
          </p>
          <div className="mx-auto mt-8 max-w-2xl">
            <SearchForm action={href("/search")} size="lg" />
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-14 px-4 py-12">
        <section aria-labelledby="hub-categories">
          <h2 id="hub-categories" className="text-2xl font-semibold text-navy-dark">
            Browse by category
          </h2>
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" data-testid="hub-categories">
            {categories.map((c) => (
              <li key={c.id}>
                <Link
                  href={href(`/c/${c.slug}`)}
                  className="flex h-full flex-col rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm hover:border-navy"
                >
                  <span className="font-medium text-slate-900">{c.name}</span>
                  <span className="text-xs text-slate-500">
                    {counts[c.id] ? `${counts[c.id]} listed` : "Be the first"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {featured.length > 0 && (
          <section aria-labelledby="hub-featured">
            <h2 id="hub-featured" className="text-2xl font-semibold text-navy-dark">
              Featured businesses
            </h2>
            <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {featured.map((l) => (
                <li key={l.workspace_id}>
                  <ListingCard listing={l} href={href(`/b/${l.slug}`)} highlight="Featured" />
                </li>
              ))}
            </ul>
          </section>
        )}

        {moreVeteran.length > 0 && (
          <section aria-labelledby="hub-veteran">
            <div className="flex items-baseline justify-between gap-4">
              <h2 id="hub-veteran" className="text-2xl font-semibold text-navy-dark">
                Veteran-owned businesses
              </h2>
              <Link href={`${href("/search")}?veteran=1`} className="text-sm font-medium text-navy hover:underline">
                See all
              </Link>
            </div>
            <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {moreVeteran.map((l) => (
                <li key={l.workspace_id}>
                  <ListingCard listing={l} href={href(`/b/${l.slug}`)} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
