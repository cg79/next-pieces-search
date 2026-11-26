"use client";
import { useState, type ReactNode } from "react";
import ClearLogButton from "./clear-log-button";
interface Entry {
  at: number;
  level: "info" | "error";
  message: string;
}
interface Detail {
  pieceName: string;
  siteId: string;
  code: string;
  brand: string;
  vin: string;
  terms: string[];
}
export default function PieceTabs({
  detail,
  log,
  results,
  resultCount,
  runGuid,
  code,
  busy,
}: {
  detail: Detail;
  log: Entry[];
  results: ReactNode;
  resultCount: number;
  runGuid: string;
  code: string;
  busy: boolean;
}) {
  const [tab, setTab] = useState<"details" | "results" | "log">("details");
  const rows: [string, string][] = [
    ["Piesă", detail.pieceName],
    ["Cod", detail.code],
    ["Marcă", detail.brand],
    ["VIN", detail.vin],
    ["Furnizor", detail.siteId],
    ["Termeni", detail.terms.join(", ")],
  ];
  return (
    <div className="piece">
      <div className="piece-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "details"}
          onClick={() => setTab("details")}
        >
          Detalii
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "results"}
          onClick={() => setTab("results")}
        >
          Rezultate ({resultCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "log"}
          onClick={() => setTab("log")}
        >
          Jurnal ({log.length})
        </button>
      </div>
      {tab === "details" ? (
        <dl>
          {rows.map(([label, value]) => (
            <div key={label} style={{ display: "contents" }}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : tab === "results" ? (
        results
      ) : log.length === 0 ? (
        <p className="note">Nicio înregistrare încă.</p>
      ) : (
        <div className="log">
          <ol>
            {log.map((entry, i) => (
              <li key={i} className={entry.level === "error" ? "error" : ""}>
                <time>{new Date(entry.at).toLocaleTimeString("ro-RO")}</time>{" "}
                {entry.message}
              </li>
            ))}
          </ol>
          <div className="job-actions center">
            <ClearLogButton
              runGuid={runGuid}
              pieceName={detail.pieceName}
              siteId={detail.siteId}
              code={code}
              disabled={busy}
            />
          </div>
        </div>
      )}
    </div>
  );
}
