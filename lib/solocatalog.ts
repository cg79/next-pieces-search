import { catalogueParts, record } from "./solocatalog-data";
import { pairingCode, readPrivateJson, writePrivateJson, removePrivateFile } from "./store";
import type { SoloUsage, SoloVehicle, SoloPart, SoloDecodeResult, SoloSearchResult, SoloDiagramsResult, SoloDiagramResult } from "./solocatalog-types";
const FILE = "solocatalog-settings";
const SCOPE = "solocatalog:settings:v1";
const API = "https://solocatalog.com/api/v1";
export class SoloCatalogError extends Error {
  constructor(public code: string, public status = 400) { super(code); }
}
export function normalizeSoloVin(value: unknown): string {
  if (typeof value !== "string") throw new SoloCatalogError("INVALID_VIN");
  const vin = value.trim().toUpperCase();
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) throw new SoloCatalogError("INVALID_VIN");
  return vin;
}
function validKey(key: unknown): key is string { return typeof key === "string" && /^scapi_[A-Za-z0-9_-]{20,200}$/.test(key); }
async function loadKey() {
  const settings = await readPrivateJson<{ apiKey: string }>(FILE, SCOPE);
  return validKey(settings?.apiKey) ? settings.apiKey : null;
}
export async function soloCatalogStatus() { return { configured: !!(await loadKey()) }; }
export async function saveSoloCatalogKey(input: unknown) {
  const key = typeof input === "string" ? input.trim() : input;
  if (!validKey(key)) throw new SoloCatalogError("INVALID_API_KEY");
  await pairingCode(); // Ensure the private data directory exists.
  await writePrivateJson(FILE, SCOPE, { apiKey: key });
  savedClient = undefined;
  return { configured: true };
}
export async function removeSoloCatalogKey() { savedClient = undefined; await removePrivateFile(FILE); return { configured: false }; }
const object = (value: unknown): Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown, max = 500) => typeof value === "string" || typeof value === "number" ? String(value).slice(0, max) : "";
function usage(headers: Headers): SoloUsage {
  const number = (name: string) => {
    const raw = headers.get(name);
    return raw !== null && /^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null;
  };
  return { plan: headers.get("x-search-plan")?.slice(0, 40) ?? null, limit: number("x-search-limit"),
    remaining: number("x-search-remaining"), charged: number("x-search-charged") };
}
async function boundedResponse(response: Response, key: string): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new SoloCatalogError("SOLO_INVALID_RESPONSE", 502);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1_048_576) { await reader.cancel(); throw new SoloCatalogError("SOLO_INVALID_RESPONSE", 502); }
      chunks.push(value);
    }
    // Never return a reflected credential, even if an upstream error or field contains it.
    return JSON.parse(Buffer.concat(chunks).toString("utf8").split(key).join("[redacted]"));
  } catch (error) {
    if (error instanceof SoloCatalogError) throw error;
    throw new SoloCatalogError("SOLO_INVALID_RESPONSE", 502);
  } finally { reader.releaseLock(); }
}
export function createSoloCatalogClient(key: string, fetcher: typeof fetch = fetch) {
  if (!validKey(key)) throw new SoloCatalogError("SOLO_NOT_CONFIGURED", 503);
  async function request(endpoint: string, payload: Record<string, unknown> | undefined, signal?: AbortSignal) {
    const timeout = AbortSignal.timeout(40_000);
    try {
      const response = await fetcher(`${API}${endpoint}`, {
        method: payload ? "POST" : "GET", redirect: "error", cache: "no-store",
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json", "X-Catalog-Lang": "en" },
        body: payload ? JSON.stringify({ ...payload, lang: "en" }) : undefined,
      });
      if (!response.ok) {
        await response.body?.cancel();
        const code = response.status === 401 || response.status === 403 ? "SOLO_AUTH_FAILED" : response.status === 402 ? "SOLO_QUOTA_EXHAUSTED" : response.status === 429 ? "SOLO_RATE_LIMITED" : response.status === 404 ? "SOLO_NOT_FOUND" : "SOLO_UNAVAILABLE";
        throw new SoloCatalogError(code, code === "SOLO_RATE_LIMITED" ? 429 : code === "SOLO_NOT_FOUND" ? 404 : code === "SOLO_QUOTA_EXHAUSTED" ? 402 : 502);
      }
      const parsed = await boundedResponse(response, key);
      const data = Array.isArray(parsed) ? { items: parsed } : object(parsed);
      if (!Object.keys(data).length || data.error) throw new SoloCatalogError("SOLO_INVALID_RESPONSE", 502);
      return { data, usage: usage(response.headers), fetchedAt: new Date().toISOString() };
    } catch (error) {
      if (error instanceof SoloCatalogError) throw error;
      throw new SoloCatalogError(signal?.aborted ? "SOLO_CANCELLED" : timeout.aborted ? "SOLO_TIMEOUT" : "SOLO_UNAVAILABLE", 503);
    }
  }
  const vehicleCache = new Map<string, { data: Record<string, unknown>; until: number }>();
  const diagramCache = new Map<string, { data: SoloDiagramResult; image: string; until: number }>();
  const retain = <T>(cache: Map<string, T>, key: string, value: T) => { if (cache.size >= 100) cache.delete(cache.keys().next().value!); cache.set(key, value); };
  async function context(vin: string, signal?: AbortSignal) {
    const cached = vehicleCache.get(vin);
    if (cached && cached.until > Date.now()) return cached.data;
    const { data } = await request("/vin/decode", { vin }, signal);
    if (text(data.vin).toUpperCase() !== vin) throw new SoloCatalogError("SOLO_INVALID_RESPONSE", 502);
    retain(vehicleCache, vin, { data, until: Date.now() + 300_000 }); return data;
  }
  function base(vin: string, data: Record<string, unknown>) {
    if (data.catalogueProvider === "bmw" || data.source === "bmw-etk") return `/catalogue/bmw/vins/${vin}`;
    if (["Toyota", "Lexus"].includes(text(data.manufacturer)) && /^[A-Za-z0-9_-]{1,60}$/.test(text(data.catalogueRegion)) && /^[A-Za-z0-9_-]{1,60}$/.test(text(data.catalogueGroupCode)))
      return `/catalogue/epc/${data.catalogueRegion}/${data.catalogueGroupCode}`;
    return null;
  }
  function figureId(value: unknown) {
    if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(value)) throw new SoloCatalogError("INVALID_DIAGRAM");
    return value;
  }
  function imagePath(raw: unknown): string {
    if (typeof raw !== "string" || !raw || raw.startsWith("//") || raw.includes("\\")) return "";
    try {
      const url = new URL(raw, "https://solocatalog.com");
      if (url.origin !== "https://solocatalog.com" || url.username || url.password || url.hash || !/^\/api\/v1\/catalogue\/(bmw|epc)\/[^?#]+$/.test(url.pathname)) return "";
      return url.pathname + url.search;
    } catch { return ""; }
  }
  const client = {
    async decode(rawVin: unknown, signal?: AbortSignal): Promise<SoloDecodeResult> {
      const vin = normalizeSoloVin(rawVin);
      const { data, ...meta } = await request("/vin/decode", { vin }, signal);
      if (text(data.vin).toUpperCase() !== vin) throw new SoloCatalogError("SOLO_INVALID_RESPONSE", 502);
      if (!text(data.manufacturer) || !text(data.model)) throw new SoloCatalogError("SOLO_NOT_FOUND", 404);
      retain(vehicleCache, vin, { data, until: Date.now() + 300_000 });
      const vehicle: SoloVehicle = {
        vin, manufacturer: text(data.manufacturer), model: text(data.model), year: text(data.year),
        engineCode: text(data.engineCode), transmission: text(data.transmission), body: text(data.body),
        market: text(data.market), steering: text(data.steering), modelCode: text(data.modelCode),
        productionMonth: text(data.productionMonth), productionStart: text(data.productionStart), productionEnd: text(data.productionEnd),
        specificationStatus: text(data.specificationStatus), catalogueResolutionStatus: text(data.catalogueResolutionStatus),
        catalogueRelease: text(data.catalogueRelease), catalogueAvailable: data.catalogueAvailable === true, source: text(data.source),
      };
      return { vehicle, ...meta };
    },
    async search(rawVin: unknown, query: unknown, signal?: AbortSignal): Promise<SoloSearchResult> {
      const vin = normalizeSoloVin(rawVin);
      if (typeof query !== "string" || !query.trim() || query.trim().length > 80) throw new SoloCatalogError("INVALID_PART_QUERY");
      const q = query.trim();
      const { data, ...meta } = await request("/lookup", { vin, q }, signal);
      if (!Array.isArray(data.results) || text(object(data.vehicle).vin).toUpperCase() !== vin) throw new SoloCatalogError("SOLO_INVALID_RESPONSE", 502);
      const parts: SoloPart[] = catalogueParts(data.results).slice(0, 100);
      return { vin, query: q, parts, total: typeof data.total === "number" && Number.isSafeInteger(data.total) && data.total >= parts.length ? data.total : parts.length, ...meta };
    },
    async diagrams(rawVin: unknown, query: unknown = "", signal?: AbortSignal): Promise<SoloDiagramsResult> {
      const vin = normalizeSoloVin(rawVin);
      if (typeof query !== "string" || query.length > 80) throw new SoloCatalogError("INVALID_PART_QUERY");
      const vehicle = await context(vin, signal), root = base(vin, vehicle);
      const result = root ? await request(`${root}/figures?vin=${vin}`, undefined, signal) : await request("/lookup", { vin, mode: "diagrams" }, signal);
      const raw: unknown = root ? result.data : result.data.diagrams;
      // Full native figure lists are arrays; request wraps them below.
      if (!root && text(object(result.data.vehicle).vin).toUpperCase() !== vin) throw new SoloCatalogError("SOLO_INVALID_RESPONSE", 502);
      if (!Array.isArray(result.data.items) && !Array.isArray(result.data.diagrams)) throw new SoloCatalogError("SOLO_INVALID_RESPONSE", 502);
      const rows = Array.isArray(raw) ? raw : Array.isArray(result.data.items) ? result.data.items : Array.isArray(result.data.diagrams) ? result.data.diagrams : [];
      const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
      const diagrams = rows.slice(0, 2000).flatMap((value: unknown) => {
        const d = record(value), id = text(d.figureNumber ?? d.id, 100), name = text(d.name, 200), section = text(d.sectionName ?? d.section ?? d.groupName, 200);
        if (!/^[A-Za-z0-9_-]{1,100}$/.test(id) || !name || !terms.every((term) => `${name} ${section} ${id}`.toLowerCase().includes(term))) return [];
        return [{ id, name, section }];
      });
      return { vin, diagrams: diagrams.slice(0, 100), total: diagrams.length, usage: result.usage, fetchedAt: result.fetchedAt };
    },
    async diagram(rawVin: unknown, rawFigure: unknown, signal?: AbortSignal): Promise<SoloDiagramResult> {
      const vin = normalizeSoloVin(rawVin), id = figureId(rawFigure), key = `${vin}:${id}`;
      const vehicle = await context(vin, signal), root = base(vin, vehicle);
      const result = root ? await request(`${root}/figures/${id}?vin=${vin}`, undefined, signal) : await request("/lookup", { vin, mode: "diagram", diagram: id }, signal);
      const data = result.data, descriptor = record(data.diagram);
      if (!root && text(object(data.vehicle).vin).toUpperCase() !== vin) throw new SoloCatalogError("SOLO_INVALID_RESPONSE", 502);
      if (!Array.isArray(data.parts) || (text(data.figureNumber ?? descriptor.figureNumber ?? data.id) && text(data.figureNumber ?? descriptor.figureNumber ?? data.id) !== id)) throw new SoloCatalogError("SOLO_INVALID_RESPONSE", 502);
      const image = imagePath(data.diagramUrl);
      const points = Array.isArray(data.callouts) ? data.callouts : [];
      const callouts = points.slice(0, 500).flatMap((value) => {
        const p = record(value);
        return typeof p.xPercent === "number" && typeof p.yPercent === "number" && p.xPercent >= 0 && p.xPercent <= 100 && p.yPercent >= 0 && p.yPercent <= 100 && text(p.callout) ? [{ callout: text(p.callout, 80), xPercent: p.xPercent, yPercent: p.yPercent }] : [];
      });
      const diagram: SoloDiagramResult = { vin, id, name: text(data.name ?? descriptor.name, 200), description: text(data.description, 1000), source: text(data.source ?? vehicle.source), release: text(vehicle.catalogueRelease),
        imageAvailable: !!image, callouts, parts: catalogueParts(data.parts, id), usage: result.usage, fetchedAt: result.fetchedAt };
      retain(diagramCache, key, { data: diagram, image, until: Date.now() + 300_000 }); return diagram;
    },
    async image(rawVin: unknown, rawFigure: unknown, signal?: AbortSignal) {
      const vin = normalizeSoloVin(rawVin), id = figureId(rawFigure), cacheKey = `${vin}:${id}`;
      let cached = diagramCache.get(cacheKey);
      if (!cached || cached.until < Date.now()) { await client.diagram(vin, id, signal); cached = diagramCache.get(cacheKey); }
      if (!cached?.image) throw new SoloCatalogError("SOLO_IMAGE_UNAVAILABLE", 404);
      try {
        const response = await fetcher(`https://solocatalog.com${cached.image}`, { headers: { Authorization: `Bearer ${key}`, "X-Catalog-Lang": "en" }, redirect: "error", cache: "no-store", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(40_000)]) : AbortSignal.timeout(40_000) });
        const type = response.headers.get("content-type")?.split(";")[0] ?? "";
        if (!response.ok || !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(type)) { await response.body?.cancel(); throw new SoloCatalogError("SOLO_IMAGE_UNAVAILABLE", 502); }
        const reader = response.body?.getReader(); if (!reader) throw new SoloCatalogError("SOLO_IMAGE_UNAVAILABLE", 502);
        const chunks: Uint8Array[] = []; let size = 0;
        try { while (true) { const {value, done} = await reader.read(); if (done) break; size += value.byteLength; if (size > 10_485_760) { await reader.cancel(); throw new SoloCatalogError("SOLO_IMAGE_UNAVAILABLE", 502); } chunks.push(value); } } finally { reader.releaseLock(); }
        return { bytes: Buffer.concat(chunks), type, usage: usage(response.headers) };
      } catch (error) { if (error instanceof SoloCatalogError) throw error; throw new SoloCatalogError("SOLO_IMAGE_UNAVAILABLE", 502); }
    },
  };
  return client;
}
let savedClient: { key: string; client: ReturnType<typeof createSoloCatalogClient> } | undefined;
export async function soloCatalogClient() {
  const key = await loadKey();
  if (!key) throw new SoloCatalogError("SOLO_NOT_CONFIGURED", 503);
  if (!savedClient || savedClient.key !== key) savedClient = { key, client: createSoloCatalogClient(key) };
  return savedClient.client;
}
