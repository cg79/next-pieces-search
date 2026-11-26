import { eoriginalAdapter } from "@/server/parts-scraper/adapters/eoriginal/eoriginal-adapter";
import { materomAdapter } from "@/server/parts-scraper/adapters/materom/materom-adapter";
import { webcatAdapter } from "@/server/parts-scraper/adapters/webcat/webcat-adapter";
import type { ISiteAdapter } from "@/server/parts-scraper/facade";

export interface ISiteRegistryEntry {
  id: string;
  name: string;
  adapter: ISiteAdapter;
}

const siteRegistry: ISiteRegistryEntry[] = [
  { id: "eoriginal", name: "eOriginal", adapter: eoriginalAdapter },
  { id: "materom", name: "Materom", adapter: materomAdapter },
  { id: "webcat", name: "WebCat", adapter: webcatAdapter },
];

const adaptersById: Record<string, ISiteAdapter> = Object.fromEntries(
  siteRegistry.map((entry) => [entry.id, entry.adapter]),
);

export { siteRegistry, adaptersById };
