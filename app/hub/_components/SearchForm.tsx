import type { HubCategory } from "@/lib/hub/types";
import { SEARCH_MAX_LENGTH } from "@/lib/hub/data";

// Plain GET form: works without JavaScript and gives shareable /search?q= URLs.
export default function SearchForm({
  action,
  q = "",
  categories,
  category = "",
  veteran = false,
}: {
  action: string;
  q?: string;
  categories?: HubCategory[];
  category?: string;
  veteran?: boolean;
  size?: "md" | "lg";
}) {
  return (
    <form action={action} method="get" role="search" style={{ width: "100%" }}>
      <div className="hub-filter">
        <label htmlFor="hub-q" className="hub-sr">
          Search businesses
        </label>
        <input id="hub-q" name="q" type="search" defaultValue={q} maxLength={SEARCH_MAX_LENGTH} placeholder="Plumber, bakery, Dover…" />
        {categories && (
          <>
            <label htmlFor="hub-category" className="hub-sr">
              Category
            </label>
            <select id="hub-category" name="category" defaultValue={category}>
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </>
        )}
        <button type="submit">Search</button>
      </div>
      {categories && (
        <label className="hub-check">
          <input type="checkbox" name="veteran" value="1" defaultChecked={veteran} style={{ width: 18, height: 18 }} />
          Veteran-owned only
        </label>
      )}
    </form>
  );
}
