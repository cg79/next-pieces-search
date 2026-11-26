import type { Page, Response } from "@playwright/test";
import { getAuthenticatedPage, ensureAuthenticated, BASE_URL } from "./session";
import {
  mapEoriginalArticles,
  type EoriginalDoSearchResponse,
  type EoriginalGetPricesResponse,
  type EoriginalPriceRaw,
} from "./map-search-response";
import type {
  IPartSearchResult,
  ISiteAdapter,
} from "@/server/parts-scraper/facade";

const GET_PRICES_TIMEOUT_MS = 15000;

async function readJsonWithRetry<T>(
  response: Response,
  retries = 2,
): Promise<T> {
  // Playwright's waitForResponse() can resolve slightly before Chromium has
  // finished buffering the body internally — reading it too early then
  // fails with a CDP "Network.getResponseBody: No resource with given
  // identifier found" error, reproduced live on this fast-responding site.
  // The resource itself isn't gone, just not ready yet, so a short retry
  // resolves it.
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return (await response.json()) as T;
    } catch (err) {
      lastError = err;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
  throw lastError;
}

async function collectPrices(
  page: Page,
  pendingRIDs: Set<string>,
  captured: Response[],
): Promise<Record<string, EoriginalPriceRaw>> {
  const pricesById: Record<string, EoriginalPriceRaw> = {};
  const deadline = Date.now() + GET_PRICES_TIMEOUT_MS;

  while (pendingRIDs.size > 0 && Date.now() < deadline) {
    const response = captured.shift();
    if (!response) {
      const arrived = await page
        .waitForResponse(
          (res) =>
            res.url().includes("/getPrices") &&
            res.request().method() === "POST",
          { timeout: Math.max(1, deadline - Date.now()) },
        )
        .catch(() => null);
      if (!arrived) break;
      // The response listener has queued it; consume it on the next iteration.
      continue;
    }

    const json = await readJsonWithRetry<EoriginalGetPricesResponse>(response);
    for (const [rID, priceEntry] of Object.entries(json.result ?? {})) {
      pricesById[rID] = priceEntry;
      pendingRIDs.delete(rID);
    }
  }

  return pricesById;
}

const BLOCKING_MODAL_SELECTOR = ".modal.show, .ui-modal__wrapper";
const MODAL_CLOSE_BUTTON_SELECTOR = ".close, .cst_close_btn";

async function dismissBlockingModal(page: Page): Promise<void> {
  // eOriginal shows various promo/notification popups that cover the search
  // box and intercept clicks — reproduced live for two different modal
  // systems on this site (Bootstrap-style "<div class='modal ... show'>" and
  // a separate "<div class='ui-modal__wrapper'>" overlay). The ui-modal
  // wrapper is *always present in the DOM* (hidden) — .count() alone is a
  // false positive, must check .isVisible() too — and confirmed live that it
  // does NOT respond to Escape at all, unlike the Bootstrap one. Its real
  // dismiss control is a "×" button (class="close cst_close_btn"), which
  // also matches Bootstrap modals' own standard close button, so one
  // strategy covers both; Escape is only the fallback when no such button
  // is found. Looping handles a second popup appearing right after the
  // first closes.
  for (let attempt = 0; attempt < 3; attempt++) {
    const modal = page.locator(BLOCKING_MODAL_SELECTOR).first();
    if (!(await modal.count()) || !(await modal.isVisible())) {
      return;
    }
    const closeButton = modal.locator(MODAL_CLOSE_BUTTON_SELECTOR).first();
    if (await closeButton.count()) {
      await closeButton.click({ timeout: 3000 }).catch(() => undefined);
    } else {
      await page.keyboard.press("Escape").catch(() => undefined);
    }
    await modal
      .waitFor({ state: "hidden", timeout: 5000 })
      .catch(() => undefined);
    // A modal-hide CSS transition can still be in flight right when
    // Playwright reports "hidden" — a short settle avoids interacting with
    // the page mid-transition, and gives a follow-up popup time to actually
    // appear before the next loop iteration checks.
    await page.waitForTimeout(500);
  }
}

async function clickSearchInput(page: Page): Promise<void> {
  // A popup can appear *during* the click attempt too (some are shown on a
  // delay after page load, not just immediately) — dismissBlockingModal()
  // before starting only catches the ones already open at that instant.
  // Retrying the click itself, dismissing whatever's blocking it in between
  // attempts, catches both cases. This popup was also observed reproducing
  // intermittently/rarely (most page loads never trigger it at all), which
  // made this hard to pin down with full confidence — a final force-click
  // (bypasses Playwright's overlay-interception check, dispatching directly
  // at the element regardless of what the accessibility tree reports on
  // top of it) is a last-resort fallback rather than giving up outright.
  const searchInput = page.locator('input[placeholder*="Cauta"]').first();
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await searchInput.click({ timeout: 10000 });
      return;
    } catch (err) {
      if (attempt === maxAttempts) {
        try {
          await searchInput.click({ force: true, timeout: 5000 });
          return;
        } catch {
          throw err;
        }
      }
      await dismissBlockingModal(page);
    }
  }
}

async function performSearch(
  page: Page,
  term: string,
): Promise<IPartSearchResult[]> {
  const captured: Response[] = [];
  const capture = (response: Response) => {
    if (
      response.url().includes("/getPrices") &&
      response.request().method() === "POST" &&
      captured.length < 1000
    )
      captured.push(response);
  };
  // Subscribe before submitting: fast price responses can precede article parsing.
  page.on("response", capture);
  try {
    await dismissBlockingModal(page);

    const articlesResponsePromise = page.waitForResponse(
      (res) =>
        res.url().includes("/search/doSearch") &&
        res.request().method() === "POST",
      { timeout: 30000 },
    );
    // If click/fill/press below throws before we await this, the promise
    // would otherwise be an orphaned rejection (once its own timeout fires
    // later) that crashes the process — attaching a throwaway catch here
    // keeps it "handled" regardless of what happens below.
    articlesResponsePromise.catch(() => undefined);

    await clickSearchInput(page);
    const searchInput = page.locator('input[placeholder*="Cauta"]').first();
    await searchInput.fill(term);
    await page.keyboard.press("Enter");

    const articlesResponse = await articlesResponsePromise;
    const articlesJson =
      await readJsonWithRetry<EoriginalDoSearchResponse>(articlesResponse);
    const articlesById = articlesJson.result?.result?.articles ?? {};
    const rIDs = Object.keys(articlesById);

    if (rIDs.length === 0) {
      return [];
    }

    const pricesById = await collectPrices(page, new Set(rIDs), captured);
    const sourceUrl = `${BASE_URL}/search/#/search?term=${encodeURIComponent(term)}`;

    return mapEoriginalArticles(articlesById, pricesById).map((result) => ({
      ...result,
      sourceUrl,
    }));
  } finally {
    page.off("response", capture);
  }
}

function isSessionExpiredUrl(page: Page): boolean {
  return page.url().includes("login") || page.url().includes("check-device");
}

function isTransientProtocolError(err: unknown): boolean {
  // Reproduced live: retrying .json() on the *same* Response object doesn't
  // help here — once CDP reports "No resource with given identifier found"
  // for a given network request, that request's body is genuinely gone, not
  // merely not-yet-ready. A fresh search (new request) reliably succeeds.
  return (
    err instanceof Error &&
    err.message.includes("Protocol error") &&
    err.message.includes("No resource with given identifier found")
  );
}

const eoriginalAdapter: ISiteAdapter = {
  siteId: "eoriginal",
  async search(term: string): Promise<IPartSearchResult[]> {
    const page = await getAuthenticatedPage();
    await ensureAuthenticated(page);

    try {
      return await performSearch(page, term);
    } catch (err) {
      // The session can expire mid-search (a click/keypress can trigger a
      // client-side redirect to /login) — this manifested for real during
      // manual verification. Re-login once and retry the whole search;
      // anything else (or a second failure) propagates as-is.
      if (isSessionExpiredUrl(page)) {
        await ensureAuthenticated(page);
        return performSearch(page, term);
      }
      if (isTransientProtocolError(err)) {
        return performSearch(page, term);
      }
      throw err;
    }
  },
};

export { eoriginalAdapter };
