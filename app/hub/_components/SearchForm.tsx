import type { HubCategory } from "@/lib/hub/types";
import { SEARCH_MAX_LENGTH } from "@/lib/hub/data";

// Plain GET form: works without JavaScript and gives shareable /search?q= URLs.
export default function SearchForm({
  action,
  q = "",
  categories,
  category = "",
  veteran = false,
  size = "md",
}: {
  action: string;
  q?: string;
  categories?: HubCategory[];
  category?: string;
  veteran?: boolean;
  size?: "md" | "lg";
}) {
  const big = size === "lg";
  return (
    <form action={action} method="get" role="search" className="w-full">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="hub-q" className="sr-only">
          Search businesses
        </label>
        <input
          id="hub-q"
          name="q"
          type="search"
          defaultValue={q}
          maxLength={SEARCH_MAX_LENGTH}
          placeholder="Plumber, bakery, Dover…"
          className={`min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-4 text-slate-900 shadow-sm focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30 ${
            big ? "py-3 text-lg" : "py-2"
          }`}
        />
        {categories && (
          <>
            <label htmlFor="hub-category" className="sr-only">
              Category
            </label>
            <select
              id="hub-category"
              name="category"
              defaultValue={category}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 shadow-sm"
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </>
        )}
        <button
          type="submit"
          className={`rounded-lg bg-navy px-5 font-semibold text-white shadow-sm hover:bg-navy-dark ${big ? "py-3 text-lg" : "py-2"}`}
        >
          Search
        </button>
      </div>
      {categories && (
        <label className="mt-2 inline-flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" name="veteran" value="1" defaultChecked={veteran} className="h-4 w-4" />
          Veteran-owned only
        </label>
      )}
    </form>
  );
}
