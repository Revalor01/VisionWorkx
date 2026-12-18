import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCategories, getCategory, searchListings } from "@/lib/hub/data";
import { HUB_NAME } from "@/lib/hub/config";
import { breadcrumbJsonLd } from "@/lib/hub/jsonld";
import { hubUrl } from "@/lib/hub/host";
import { hubLinker } from "@/lib/hub/request";
import ListingCard from "../../_components/ListingCard";
import SearchForm from "../../_components/SearchForm";
import JsonLd from "../../_components/JsonLd";

type Props = { params: Promise<{ category: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const category = await getCategory((await params).category);
  if (!category) notFound();
  const description = category.description ?? `Local ${category.name.toLowerCase()} businesses listed on ${HUB_NAME}.`;
  return {
    title: category.name,
    description,
    alternates: { canonical: hubUrl(`/c/${category.slug}`) },
    openGraph: { title: `${category.name} · ${HUB_NAME}`, description, url: hubUrl(`/c/${category.slug}`) },
  };
}

export default async function HubCategoryPage({ params }: Props) {
  const slug = (await params).category;
  const [category, categories, href] = await Promise.all([getCategory(slug), getCategories(), hubLinker()]);
  if (!category) notFound();
  const listings = await searchListings({ categoryId: category.id });

  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: HUB_NAME, url: hubUrl("/") },
          { name: category.name, url: hubUrl(`/c/${category.slug}`) },
        ])}
      />
      <div className="hub-page-head">
        <div className="hub-wrap">
          <nav aria-label="Breadcrumb" className="hub-crumbs">
            <Link href={href("/")}>Hub</Link> / <span>{category.name}</span>
          </nav>
          <h1 className="hub-h2" style={{ fontSize: 36, marginTop: 6 }}>{category.name}</h1>
          {category.description && <p style={{ marginTop: 8, maxWidth: 640, color: "#46526f" }}>{category.description}</p>}
          <SearchForm action={href("/search")} categories={categories} category={category.slug} />
        </div>
      </div>
      <div className="hub-section" style={{ paddingTop: 32 }}>
        <div className="hub-wrap">
        {listings.length === 0 ? (
          <p className="hub-empty">No {category.name.toLowerCase()} businesses are listed yet.</p>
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
