import { chmodSync, mkdirSync } from "node:fs";
import path from "node:path";
import { dataDir } from "./store";
import type { IPartSearchResult } from "../src/server/parts-scraper/facade";

// Local SQLite file, separate from FullSD's Mongo. Holds supplier results only (never credentials).
// Loaded at runtime so the bundler does not try to resolve the experimental node:sqlite builtin.
interface Statement {
  run(...values: unknown[]): { lastInsertRowid: number | bigint };
  all(...values: unknown[]): Record<string, unknown>[];
}
interface Database {
  exec(sql: string): void;
  prepare(sql: string): Statement;
}
let database: Database | undefined;
function db(): Database {
  if (database) return database;
  const { DatabaseSync } = process.getBuiltinModule(
    "node:sqlite",
  ) as unknown as {
    DatabaseSync: new (file: string) => Database;
  };
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const file = path.join(dataDir, "search-log.sqlite");
  database = new DatabaseSync(file);
  chmodSync(file, 0o600);
  database.exec(`
    CREATE TABLE IF NOT EXISTS searches (
      id INTEGER PRIMARY KEY, run_guid TEXT NOT NULL, piece_guid TEXT NOT NULL,
      piece_name TEXT, site_id TEXT NOT NULL, term TEXT NOT NULL,
      started_at INTEGER NOT NULL, duration_ms INTEGER NOT NULL,
      result_count INTEGER NOT NULL, error TEXT
    );
    CREATE INDEX IF NOT EXISTS searches_run ON searches (run_guid, started_at);
    CREATE TABLE IF NOT EXISTS results (
      id INTEGER PRIMARY KEY, search_id INTEGER NOT NULL, position INTEGER NOT NULL,
      code TEXT, name TEXT, brand TEXT, category TEXT,
      price_value REAL, price_currency TEXT, price_with_vat INTEGER,
      stock_status TEXT, stock_qty INTEGER, delivery TEXT,
      source_url TEXT, image_url TEXT
    );
    CREATE INDEX IF NOT EXISTS results_search ON results (search_id);
  `);
  return database;
}
const MAX_RESULTS = 100;
const httpsOnly = (value: string | null) =>
  value?.startsWith("https://") ? value.slice(0, 2000) : null;
export interface SearchRecord {
  runGuid: string;
  pieceGuid: string;
  pieceName?: string;
  siteId: string;
  term: string;
  startedAt: number;
  durationMs: number;
  results: IPartSearchResult[];
  error?: string;
}
export function recordSearch(record: SearchRecord) {
  const conn = db();
  const { lastInsertRowid } = conn
    .prepare(
      `INSERT INTO searches (run_guid, piece_guid, piece_name, site_id, term, started_at, duration_ms, result_count, error)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      record.runGuid,
      record.pieceGuid,
      record.pieceName ?? null,
      record.siteId,
      record.term,
      record.startedAt,
      record.durationMs,
      record.results.length,
      record.error?.slice(0, 400) ?? null,
    );
  const insert = conn.prepare(
    `INSERT INTO results (search_id, position, code, name, brand, category, price_value, price_currency,
       price_with_vat, stock_status, stock_qty, delivery, source_url, image_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  record.results
    .slice(0, MAX_RESULTS)
    .forEach((r, position) =>
      insert.run(
        lastInsertRowid,
        position,
        r.code,
        r.name,
        r.brand,
        r.category,
        r.price?.value ?? null,
        r.price?.currency ?? null,
        r.price ? (r.price.withVat ? 1 : 0) : null,
        r.stock.status,
        r.stock.qty,
        r.delivery,
        httpsOnly(r.sourceUrl),
        httpsOnly(r.imageUrl),
      ),
    );
}
export interface LoggedSearch {
  id: number;
  piece_name: string | null;
  piece_guid: string;
  site_id: string;
  term: string;
  started_at: number;
  duration_ms: number;
  result_count: number;
  error: string | null;
  results: Record<string, unknown>[];
}
export function searchesFor(runGuid: string): LoggedSearch[] {
  const conn = db();
  return conn
    .prepare(
      "SELECT * FROM searches WHERE run_guid = ? ORDER BY started_at DESC",
    )
    .all(runGuid)
    .map((row) => ({
      ...(row as unknown as LoggedSearch),
      results: conn
        .prepare("SELECT * FROM results WHERE search_id = ? ORDER BY position")
        .all(row.id),
    }));
}
function deleteWhere(where: string, ...values: string[]) {
  const conn = db();
  conn
    .prepare(
      `DELETE FROM results WHERE search_id IN (SELECT id FROM searches WHERE ${where})`,
    )
    .run(...values);
  conn.prepare(`DELETE FROM searches WHERE ${where}`).run(...values);
}
export const clearSearches = (runGuid: string) =>
  deleteWhere("run_guid = ?", runGuid);
export const clearPieceSearches = (
  runGuid: string,
  pieceName: string,
  siteId: string,
  pieceGuid?: string,
) =>
  pieceGuid ? deleteWhere("run_guid = ? AND piece_guid = ? AND site_id = ?", runGuid, pieceGuid, siteId) : deleteWhere(
    "run_guid = ? AND piece_name IS ? AND site_id = ?",
    runGuid,
    pieceName,
    siteId,
  );
export const renamePiece = (runGuid: string, from: string, to: string, pieceGuid?: string) =>
  db()
    .prepare(
      `UPDATE searches SET piece_name = ? WHERE run_guid = ? AND ${pieceGuid ? "piece_guid = ?" : "piece_name IS ?"}`,
    )
    .run(to, runGuid, pieceGuid ?? from);
