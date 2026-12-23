import catalogDefault from "./catalog.default.json";
import ecosystemDefault from "./ecosystem.default.json";
import type { Catalog, Ecosystem } from "./types";

// Built-in catalog and ecosystem, copied from the offline app's catalog.default.json /
// ecosystem.default.json. Used until the operator saves their own in Catalog & pricing /
// Ecosystem (a vw_na_settings row), and by "Reset to defaults".
export const DEFAULT_CATALOG = catalogDefault as unknown as Catalog;
export const DEFAULT_ECOSYSTEM = ecosystemDefault as unknown as Ecosystem;

// Modules added after operators had already saved their own catalog.
const ADDED_MODULES = ["seo-foundations", "seo-tracking", "seo-service-pages", "seo-local", "seo-care"];

/** A saved catalog with any newer built-in modules appended. Its own entries and prices are untouched. */
export function withNewModules(catalog: Catalog): Catalog {
  const have = new Set(catalog.modules.map((m) => m.id));
  const missing = DEFAULT_CATALOG.modules.filter((m) => ADDED_MODULES.includes(m.id) && !have.has(m.id));
  return missing.length ? { ...catalog, modules: [...catalog.modules, ...missing] } : catalog;
}
