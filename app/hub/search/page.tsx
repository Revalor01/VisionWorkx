import type { Metadata } from "next";
import { cleanQuery, getCategories, searchListings } from "@/lib/hub/data";
import { hubUrl } from "@/lib/hub/host";
import { hubLinker } from "@/lib/hub/request";
import ListingCard from "../_components/ListingCard";
import SearchForm from "../_components/SearchForm";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const q = [cleanQuery(sp.q), cleanQuery(sp.town)].filter(Boolean).join(" ");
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
  // The home page's second box (town) is searched together with the first.
  const q = [cleanQuery(sp.q), cleanQuery(sp.town)].filter(Boolean).join(" ").slice(0, 100);
  const veteran = sp.veteran === "1";
  const [categories, href] = await Promise.all([getCategories(), hubLinker()]);
  const categorySlug = typeof sp.category === "string" ? sp.category : "";
  const category = categories.find((c) => c.slug === categorySlug);
  const listings = await searchListings({ q, categoryId: category?.id, veteranOnly: veteran, limit: 48 });

  const heading = q ? `Results for “${q}”` : category ? category.name : veteran ? "Veteran-owned businesses" : "All businesses";

  return (
    <>
      <div className="hub-page-head">
        <div className="hub-wrap">
          <h1 className="hub-h2" style={{ fontSize: 36 }}>{heading}</h1>
          <SearchForm action={href("/search")} q={q} categories={categories} category={category?.slug ?? ""} veteran={veteran} />
        </div>
      </div>
      <div className="hub-section" style={{ paddingTop: 32 }}>
        <div className="hub-wrap">
        <p className="hub-note" style={{ fontSize: 14, marginBottom: 16 }} data-testid="hub-result-count" aria-live="polite">
          {listings.length === 1 ? "1 business" : `${listings.length} businesses`}
        </p>
        {listings.length === 0 ? (
          <p className="hub-empty">No businesses match that search. Try a different word or another category.</p>
        ) : (
          <ul className="hub-cards" data-testid="hub-results">
            {listings.map((l) => (
              <li key={l.workspace_id}>
                <ListingCard listing={l} href={href(`/b/${l.slug}`)} />
              </li>
            ))}
          </ul>
        )}
        </div>
      </div>
    </>
  );
}
