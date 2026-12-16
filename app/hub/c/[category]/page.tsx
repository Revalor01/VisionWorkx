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
    <div className="mx-auto max-w-6xl px-4 py-10">
      <JsonLd
        data={breadcrumbJsonLd([
          { name: HUB_NAME, url: hubUrl("/") },
          { name: category.name, url: hubUrl(`/c/${category.slug}`) },
        ])}
      />
      <nav aria-label="Breadcrumb" className="text-sm text-slate-500">
        <Link href={href("/")} className="hover:text-navy">
          Hub
        </Link>{" "}
        / <span className="text-slate-700">{category.name}</span>
      </nav>
      <h1 className="mt-2 text-3xl font-bold text-navy-dark">{category.name}</h1>
      {category.description && <p className="mt-2 max-w-2xl text-slate-600">{category.description}</p>}
      <div className="mt-6 max-w-3xl">
        <SearchForm action={href("/search")} categories={categories} category={category.slug} />
      </div>

      {listings.length === 0 ? (
        <p className="mt-10 rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">
          No {category.name.toLowerCase()} businesses are listed yet.
        </p>
      ) : (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="hub-results">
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
