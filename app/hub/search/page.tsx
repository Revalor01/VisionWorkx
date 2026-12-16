import type { Metadata } from "next";
import { cleanQuery, getCategories, searchListings } from "@/lib/hub/data";
import { hubUrl } from "@/lib/hub/host";
import { hubLinker } from "@/lib/hub/request";
import ListingCard from "../_components/ListingCard";
import SearchForm from "../_components/SearchForm";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const q = cleanQuery(sp.q);
  const filtered = !!(q || sp.category || sp.veteran);
  return {
    title: q ? `Search: ${q}` : "Browse businesses",
    alternates: { canonical: hubUrl("/search") },
    // Result pages for arbitrary searches shouldn't be indexed; the plain browse page can be.
    robots: filtered ? { index: false, follow: true } : undefined,
  };
}

export default async function HubSearchPage({ searchParams }: Props) {
  const sp = await searchParams;
  const q = cleanQuery(sp.q);
  const veteran = sp.veteran === "1";
  const [categories, href] = await Promise.all([getCategories(), hubLinker()]);
  const categorySlug = typeof sp.category === "string" ? sp.category : "";
  const category = categories.find((c) => c.slug === categorySlug);
  const listings = await searchListings({ q, categoryId: category?.id, veteranOnly: veteran, limit: 48 });

  const heading = q ? `Results for “${q}”` : category ? category.name : veteran ? "Veteran-owned businesses" : "All businesses";

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold text-navy-dark">{heading}</h1>
      <div className="mt-6 max-w-3xl">
        <SearchForm action={href("/search")} q={q} categories={categories} category={category?.slug ?? ""} veteran={veteran} />
      </div>
      <p className="mt-6 text-sm text-slate-500" data-testid="hub-result-count" aria-live="polite">
        {listings.length === 1 ? "1 business" : `${listings.length} businesses`}
      </p>
      {listings.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">
          No businesses match that search. Try a different word or another category.
        </p>
      ) : (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="hub-results">
          {listings.map((l) => (
            <li key={l.workspace_id}>
              <ListingCard listing={l} href={href(`/b/${l.slug}`)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
