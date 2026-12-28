import catalogJson from "@/content/catalog.json";
import { slugify, type Guide } from "./schema";

type CatalogApp = { name: string; id: string; managed: boolean };
/** Every app in Composio's directory, and whether Composio already runs an OAuth app for it. */
export const catalog = catalogJson as { source: string; readOn: string; apps: CatalogApp[] };

const byKey = new Map(catalog.apps.flatMap((a) => [[slugify(a.name), a] as const, [slugify(a.id), a] as const]));

export const isCatalogApp = (slug: string) => byKey.has(slug);

export function inCatalog(slug: string): Guide["composio"] {
  const hit = byKey.get(slug);
  return hit ? { managed: hit.managed, id: hit.id } : null;
}
