export interface IPartSearchResult {
  code: string;
  name: string;
  brand: string;
  category: string;
  imageUrl: string | null;
  price: { value: number; currency: string; withVat: boolean } | null;
  stock: {
    status: "available" | "unknown_ask_supplier";
    qty: number | null;
  };
  delivery: string | null;
  sourceUrl: string | null;
  raw: Record<string, unknown>;
}

export interface IPartSearchResponse {
  source: string;
  query: string;
  fetchedAt: number;
  results: IPartSearchResult[];
}

export interface ISiteAdapter {
  readonly siteId: string;
  search(term: string): Promise<IPartSearchResult[]>;
}
