import type { Page } from "@playwright/test";
import { getAuthenticatedPage, ensureAuthenticated, LOGIN_URL } from "./session";
import { mapWebcatRows, type WebcatArticleRow } from "./map-search-response";
import type { IPartSearchResult, ISiteAdapter } from "@/server/parts-scraper/facade";

// Runs inside the browser: walks the results table's rows in document
// order, tracking the current genart (category) / einspeiser (brand)
// group headers, and extracts one entry per distinct article (deduped by
// its internal id, since the same row is rendered twice for the
// full/compact view toggle).
function extractRows(): WebcatArticleRow[] {
  const table = document.getElementById("main_artikel_panel_maintable");
  if (!table) {
    return [];
  }

  const rows = Array.from(table.querySelectorAll("tr"));
  const results: WebcatArticleRow[] = [];
  const seenIds = new Set<string>();
  let currentCategory = "";
  let currentBrand = "";

  for (const row of rows) {
    const rowType = row.getAttribute("row_type");
    if (rowType === "genart") {
      currentCategory = row.innerText.trim();
      continue;
    }
    if (rowType === "einspeiser") {
      currentBrand = row.innerText.trim();
      continue;
    }
    if (rowType !== "artikel1") {
      continue;
    }

    const checkbox = row.querySelector<HTMLInputElement>(
      'input[type="checkbox"][name^="artid#"]',
    );
    if (!checkbox) {
      continue;
    }
    // name format: artid#internalId#genartnr#..#..#einspnr#codeSpaced#codeCompact#category##guid##qty
    const parts = checkbox.name.split("#");
    const internalId = parts[1];
    if (!internalId || seenIds.has(internalId)) {
      continue;
    }
    seenIds.add(internalId);

    const erpImg = row.querySelector<HTMLImageElement>(
      '.erp_status_pnl img[eartnr]',
    );
    const erpHidden = row.querySelector<HTMLInputElement>(
      '.erp_status_pnl input[type="hidden"]',
    );

    results.push({
      internalId,
      code: parts[7] || "",
      brand: currentBrand,
      category: parts[8] || currentCategory,
      erpstatus: erpImg?.getAttribute("erpstatus") ?? null,
      hiddenErpValue: erpHidden?.getAttribute("value") ?? null,
    });
  }

  return results;
}

async function performSearch(page: Page, term: string): Promise<IPartSearchResult[]> {
  const searchInput = page.locator("#tp_articlesearch_txt_art_direkt");
  await searchInput.click();
  await searchInput.fill(term);
  await page.click("#tp_articlesearch_imgBtn");
  await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => undefined);
  // The per-row ERP status panel resolves via an async round-trip after
  // the postback settles (its hidden field reads the placeholder "na"
  // until then) — wait for that to actually happen rather than guessing
  // with a fixed delay, which was unreliable under real cold-start timing.
  await page
    .waitForFunction(
      () => {
        const inputs = Array.from(
          document.querySelectorAll('.erp_status_pnl input[type="hidden"]'),
        );
        return inputs.length > 0 && inputs.every((el) => el.getAttribute("value") !== "na");
      },
      { timeout: 20000 },
    )
    .catch(() => undefined);

  const rows = await page.evaluate(extractRows);
  // Unlike eoriginal/materom, this isn't a search-results deep link — the
  // real catalog lives on a session-token-bound domain that must never be
  // hardcoded (see session.ts). LOGIN_URL is the closest stable, reusable
  // URL: it gets the user back to WebCat to search again manually.
  return mapWebcatRows(rows).map((result) => ({ ...result, sourceUrl: LOGIN_URL }));
}

function isSessionExpiredUrl(page: Page): boolean {
  return page.url().includes("webcat-solutions.com");
}

const webcatAdapter: ISiteAdapter = {
  siteId: "webcat",
  async search(term: string): Promise<IPartSearchResult[]> {
    const page = await getAuthenticatedPage();
    await ensureAuthenticated(page);

    try {
      return await performSearch(page, term);
    } catch (err) {
      if (!isSessionExpiredUrl(page)) {
        throw err;
      }
      await ensureAuthenticated(page);
      return performSearch(page, term);
    }
  },
};

export { webcatAdapter };
