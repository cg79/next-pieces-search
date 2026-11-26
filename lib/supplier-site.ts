/** Public catalog addresses only; credentials and session URLs belong in the login flow. */
export function normalizeSupplierUrl(input: unknown): string {
  if (typeof input !== "string" || input.trim().length > 1000 || !input.trim())
    throw new Error("INVALID_SITE");
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(input.trim()) ? input.trim() : `https://${input.trim()}`);
  } catch { throw new Error("INVALID_SITE"); }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) ||
      /(?:^|\.)(?:localhost|local|internal|lan|home|invalid)$/.test(host) ||
      url.search || url.hash)
    throw new Error("INVALID_SITE");
  return url.href;
}

/** Permit just the saved website and its www alias, not arbitrary supplier subdomains. */
export function isCustomSupplierUrl(value: string, siteUrl: string): boolean {
  try {
    const site = new URL(normalizeSupplierUrl(siteUrl));
    const target = new URL(value);
    return target.protocol === "https:" && !target.username && !target.password && !target.port &&
      target.hostname.replace(/^www\./, "") === site.hostname.replace(/^www\./, "");
  } catch { return false; }
}
