export const PARTS_SITES = [
  { id: "eoriginal", name: "eOriginal", url: "https://www3.eoriginal.ro" },
  { id: "materom", name: "Materom", url: "https://shop.materom.ro" },
  {
    id: "webcat",
    name: "WebCat",
    url: "https://www.webcat-solutions.com/ro/portal/",
  },
] as const;
export type PartsSiteId = (typeof PARTS_SITES)[number]["id"];
export interface PartsConnectionView {
  siteId: PartsSiteId;
  username: string;
  configured: boolean;
  enabled: boolean;
  revision: string;
  authRequired?: boolean;
}
export interface PartsSearchCandidate {
  code: string;
  name: string;
  brand: string;
  price: { value: number; currency: string; withVat: boolean } | null;
  stock: { status: "available" | "unknown_ask_supplier"; qty: number | null };
  delivery: string | null;
  sourceUrl: string | null;
}
/** Compact supplier offer stored on the piece after a search (latest run only). */
export interface PartsSupplierQuote extends PartsSearchCandidate {
  siteId: PartsSiteId;
  runGuid: string;
  fetchedAt: number;
}
export const MAX_SUPPLIER_QUOTES = 5;
/** Cheapest priced candidates first; unpriced ones are kept only to fill the list. */
export function pickSupplierQuotes(
  tasks: PartsSearchTask[],
  runGuid: string,
): PartsSupplierQuote[] {
  return tasks
    .flatMap((task) =>
      task.candidates.map((candidate) => ({
        ...candidate,
        siteId: task.siteId,
        runGuid,
        fetchedAt: task.fetchedAt ?? Date.now(),
      })),
    )
    .sort(
      (a, b) =>
        (a.price?.value ?? Number.POSITIVE_INFINITY) -
        (b.price?.value ?? Number.POSITIVE_INFINITY),
    )
    .slice(0, MAX_SUPPLIER_QUOTES);
}

export interface PartsSearchTask {
  pieceGuid: string;
  pieceName: string;
  snapshot: { code: string; brand: string; vin: string };
  siteId: PartsSiteId;
  connectionRevision: string;
  terms: string[];
  status: "pending" | "done" | "failed";
  attempts: number;
  nextAt: number;
  candidates: PartsSearchCandidate[];
  queriedTerms?: string[];
  fetchedAt?: number;
  error?: string;
}
export interface PartsSearchRunView {
  execution?: "local";
  guid: string;
  state: "queued" | "running" | "completed" | "cancelled" | "failed";
  createdAt: number;
  updatedAt: number;
  tasks: PartsSearchTask[];
}
export const PARTS_SEARCH_ERRORS: Record<string, string> = {
  LOCAL_PAIRING_REQUIRED:
    "Deschide localhost:3050 și copiază codul de asociere locală în câmpul de mai jos.",
  LOCAL_UNAVAILABLE:
    "Aplicația locală nu răspunde. Pornește next-pieces-search pe portul 3050 și permite accesul la localhost în browser.",
  LOCAL_DISPATCH_FAILED:
    "Cererea a fost salvată, dar trimiterea locală nu a fost confirmată. Apasă Retrimite local sau anulează căutarea.",
  INVALID_REQUEST: "Verifică datele introduse.",
  NOT_AUTHORIZED: "Nu ai acces la acest service.",
  NO_TOKEN: "Autentifică-te din nou.",
  CONNECTION_REQUIRED:
    "Configurează și activează contul fiecărui furnizor selectat.",
  CONFIG_CHANGED:
    "Configurația furnizorului s-a schimbat. Pornește o căutare nouă.",
  ACTIVE_SEARCH: "Există deja o căutare în desfășurare pentru acest service.",
  CONFLICT:
    "Configurația a fost modificată. Închide și redeschide configurarea.",
  PIECES_NOT_FOUND:
    "Unele piese nu mai există în acest service. Reîncarcă lista.",
  AUTH_REQUIRED:
    "Autentificarea la furnizor a eșuat sau necesită intervenție. Verifică datele contului.",
  SEARCH_FAILED:
    "Furnizorul nu a răspuns corect. Încearcă o căutare nouă mai târziu.",
  SEARCH_TIMEOUT: "Furnizorul nu a răspuns în timpul disponibil.",
  ENCRYPTION_NOT_CONFIGURED:
    "Configurarea securizată a furnizorilor nu este activată pe server.",
  WORKER_UNAVAILABLE:
    "Workerul de căutare nu este disponibil. Încearcă mai târziu.",
  INTERNAL_ERROR: "Operația nu a reușit. Încearcă din nou.",
};
