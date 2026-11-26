import { isCustomSupplierUrl } from "../../../lib/supplier-site";
import type { IPartSearchResult } from "./facade";
import type {
  PartsSearchCandidate,
} from "@/shared/service-auto/parts-search";

const trim = (value: string | null | undefined, max = 500): string =>
  (value ?? "").slice(0, max);
export function safeCandidate(
  result: IPartSearchResult,
  siteId: string,
  supplierUrl?: string,
): PartsSearchCandidate {
  let sourceUrl: string | null = null;
  try {
    const url = new URL(result.sourceUrl ?? "");
    const hosts: Record<string, string> = {
      eoriginal: "www3.eoriginal.ro",
      materom: "shop.materom.ro",
      webcat: "www.webcat-solutions.com",
    };
    if (
      url.protocol === "https:" &&
      (url.hostname === hosts[siteId] || (siteId.startsWith("custom-") && !!supplierUrl && isCustomSupplierUrl(url.href, supplierUrl))) &&
      !url.username &&
      !url.password
    )
      sourceUrl = url.href.slice(0, 2000);
  } catch {
    /* A malformed supplier link is not rendered. */
  }
  return {
    code: trim(result.code, 150),
    name: trim(result.name),
    brand: trim(result.brand, 150),
    price:
      result.price &&
      Number.isFinite(result.price.value) &&
      result.price.value >= 0
        ? {
            value: result.price.value,
            currency: trim(result.price.currency, 10),
            withVat: result.price.withVat === true,
          }
        : null,
    stock: {
      status:
        result.stock.status === "available"
          ? "available"
          : "unknown_ask_supplier",
      qty:
        result.stock.qty !== null && Number.isFinite(result.stock.qty)
          ? Math.max(0, result.stock.qty)
          : null,
    },
    delivery: result.delivery !== null ? trim(result.delivery) : null,
    sourceUrl,
  };
}

export function classifySearchError(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (
    /login failed|Missing .*USERNAME|password|captcha|check-device|authe?nticat/i.test(
      message,
    )
  )
    return "AUTH_REQUIRED";
  if (/timeout|timed out/i.test(message)) return "SEARCH_TIMEOUT";
  return "SEARCH_FAILED";
}
