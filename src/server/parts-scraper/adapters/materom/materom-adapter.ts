import type { Page } from "@playwright/test";
import { getAuthenticatedPage, ensureAuthenticated, BASE_URL } from "./session";
import {
  mapMateromResults,
  type MateromAvailabilityResponse,
} from "./map-search-response";
import type { IPartSearchResult, ISiteAdapter } from "@/server/parts-scraper/facade";

async function performSearch(page: Page, term: string): Promise<IPartSearchResult[]> {
  const availabilityResponsePromise = page.waitForResponse(
    (res) =>
      res.url().includes("/api/availability-v2") &&
      res.request().method() === "GET",
    { timeout: 30000 },
  );
  // If click/fill/press below throws before we await this, the promise
  // would otherwise be an orphaned rejection (once its own timeout fires
  // later) that crashes the process — attaching a throwaway catch here
  // keeps it "handled" regardless of what happens below.
  availabilityResponsePromise.catch(() => undefined);

  const searchInput = page.locator('input[placeholder*="Cau"]').first();
  await searchInput.click();
  await searchInput.fill(term);
  await page.keyboard.press("Enter");

  const availabilityResponse = await availabilityResponsePromise;
  const json = (await availabilityResponse.json()) as MateromAvailabilityResponse;
  const sourceUrl = `${BASE_URL}/search-v2?q=${encodeURIComponent(term)}`;

  return mapMateromResults(json.results ?? []).map((result) => ({ ...result, sourceUrl }));
}

function isSessionExpiredUrl(page: Page): boolean {
  return page.url().includes("/login");
}

const materomAdapter: ISiteAdapter = {
  siteId: "materom",
  async search(term: string): Promise<IPartSearchResult[]> {
    const page = await getAuthenticatedPage();
    await ensureAuthenticated(page);

    try {
      return await performSearch(page, term);
    } catch (err) {
      // Same class of risk as eoriginal: the session can expire mid-search
      // on a long-lived page. Re-login once and retry the whole search.
      if (!isSessionExpiredUrl(page)) {
        throw err;
      }
      await ensureAuthenticated(page);
      return performSearch(page, term);
    }
  },
};

export { materomAdapter };
