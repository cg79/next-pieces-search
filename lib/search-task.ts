import type { IPartSearchResult } from "../src/server/parts-scraper/facade";
import { matchOffer, normalizeCode } from "./offers";
import { classifySearchError } from "../src/server/parts-scraper/search-result";

interface SearchOutcome {
  term: string;
  startedAt: number;
  durationMs: number;
  results: IPartSearchResult[];
  error?: string;
}
interface SearchOptions {
  useAiAgent: boolean;
  preferredCode?: string;
  preferredBrand?: string;
  terms: string[];
  signal: AbortSignal;
  queriedTerms: string[];
  scrape: (term: string) => Promise<IPartSearchResult[]>;
  agent: () => Promise<IPartSearchResult[]>;
  agentReady: () => Promise<boolean>;
  record: (outcome: SearchOutcome) => void;
  log: (message: string, level?: "info" | "error") => Promise<void>;
}

// One execution mode per run. Unchecked searches never invoke or consume AI.
export async function searchTask(options: SearchOptions): Promise<IPartSearchResult[]> {
  const { signal, terms, record, log } = options;
  const checkAborted = () => {
    if (signal.aborted) throw new Error("SEARCH_ABORTED");
  };
  const prioritized = (results: IPartSearchResult[]) => {
    const rank = { exact: 0, other_brand: 1, review: 2 };
    const request = { code: options.preferredCode ?? "", brand: options.preferredBrand ?? "" };
    return [...results].sort((a, b) => rank[matchOffer(request, a)] - rank[matchOffer(request, b)]);
  };
  checkAborted();
  if (options.useAiAgent) {
    const term = `agent: ${terms[0] ?? ""}`;
    const startedAt = Date.now();
    try {
      if (!(await options.agentReady())) {
        await log("agentul AI nu este autentificat. Rulează claude auth login și pornește o căutare nouă.", "error");
        throw new Error("AI_AGENT_UNAVAILABLE");
      }
      checkAborted();
      options.queriedTerms.push(...terms);
      await log("pornesc agentul AI; preia navigarea în catalog.");
      const results = await options.agent();
      checkAborted();
      record({ term, startedAt, durationMs: Date.now() - startedAt, results });
      await log(`agentul a găsit ${results.length} rezultate în ${Date.now() - startedAt} ms.`);
      return prioritized(results);
    } catch (failure) {
      const error = failure instanceof Error ? failure.message : "eroare necunoscută";
      record({ term, startedAt, durationMs: Date.now() - startedAt, results: [], error });
      await log(`agentul a eșuat: ${error}.`, "error");
      throw failure;
    }
  }

  let scraperFailure: unknown;
  const fallback: IPartSearchResult[] = [];
  for (const term of terms) {
    checkAborted();
    options.queriedTerms.push(term);
    const startedAt = Date.now();
    let results: IPartSearchResult[];
    try {
      results = await options.scrape(term);
      checkAborted();
    } catch (failure) {
      const error = failure instanceof Error ? failure.message : "eroare necunoscută";
      record({ term, startedAt, durationMs: Date.now() - startedAt, results: [], error });
      await log(`termenul „${term}” a eșuat după ${Date.now() - startedAt} ms: ${error}.`, "error");
      if (signal.aborted || (failure instanceof Error && failure.message === "AUTH_REQUIRED") || classifySearchError(failure) === "AUTH_REQUIRED") throw failure;
      scraperFailure = failure;
      continue;
    }
    record({ term, startedAt, durationMs: Date.now() - startedAt, results });
    await log(`termenul „${term}” → ${results.length} rezultate în ${Date.now() - startedAt} ms${results.length ? `; păstrez primele ${Math.min(results.length, 10)}` : "; încerc următorul termen"}.`);
    if (results.length) {
      fallback.push(...results);
      if (!options.preferredCode || results.some((r) => normalizeCode(r.code) === normalizeCode(options.preferredCode!))) return prioritized(results);
    }
  }
  checkAborted();
  if (fallback.length) return prioritized(fallback);
  if (scraperFailure !== undefined) throw scraperFailure;
  return [];
}
