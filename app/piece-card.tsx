"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import ModalDlg from "./modal-dlg";
import ClearLogButton from "./clear-log-button";
import OffersComparison from "./offers-comparison";
import type { Offer } from "../lib/offers";
import Tabs, { Tab } from "./tabs";
import Collapse from "./collapse";
import JobQuote from "./job-quote";
interface Entry {
  at: number;
  level: "info" | "error" | "success";
  message: string;
}
export interface Supplier {
  siteId: string;
  name: string;
  terms: string[];
  results: ReactNode;
  resultCount: number;
  log: Entry[];
}
import SoloEvidence from "./solo-evidence";
import type { SoloSelection } from "../lib/solocatalog-types";
interface Piece {
  identification?: SoloSelection;
  pieceName: string;
  code: string;
  brand: string;
  vin: string;
}
const FIELDS = [
  ["pieceName", "Piesă"],
  ["code", "Cod"],
  ["brand", "Marcă"],
  ["vin", "VIN"],
] as const;
// One piece: its details once, then one tab per supplier with "Rezultate" and "Jurnal".
export default function PieceCard({
  piece,
  pieceGuid,
  fullsd,
  offers,
  suppliers,
  runGuid,
  code,
  busy,
  editable,
  actions,
  remove,
  status,
}: {
  piece: Piece;
  pieceGuid?: string;
  /** Sent from FullSD: searches start by themselves and offers can go into the car's estimate. */
  fullsd?: boolean;
  offers: Offer[];
  suppliers: Supplier[];
  runGuid: string;
  code: string;
  busy: boolean;
  editable: boolean;
  actions?: ReactNode;
  status?: ReactNode;
  remove?: ReactNode;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(piece);
  const [error, setError] = useState(false);
  const [supplierTab, setSupplierTab] = useState(0);
  const [inner, setInner] = useState<Record<string, number>>({});
  async function save() {
    setError(false);
    try {
      const response = await fetch("/api/local-search", {
        method: "POST",
        credentials: "omit",
        headers: {
          "Content-Type": "application/json",
          "X-Parts-Local-Code": code,
        },
        body: JSON.stringify({ runGuid, pieceGuid, ...draft }),
      });
      if (!response.ok) throw new Error();
      router.refresh();
    } catch {
      setError(true);
      return false;
    }
  }
  return (
    <Collapse
      open
      className={busy ? "busy" : undefined}
      aside={
        <>
          {fullsd && (
            <svg className="fullsd-icon" viewBox="0 0 24 24" width="18" height="18" role="img" aria-label="Trimisă din FullSD">
              <title>Trimisă din FullSD</title>
              <rect width="24" height="24" rx="6" fill="currentColor" />
              <text x="12" y="16" textAnchor="middle" fontSize="10" fontWeight="700" fill="#fff">FS</text>
            </svg>
          )}
          {busy && (
            <svg
              className="spinner"
              viewBox="0 0 24 24"
              width="16"
              height="16"
              role="img"
              aria-label="Se caută"
            >
              <circle
                cx="12"
                cy="12"
                r="9"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeOpacity=".25"
              />
              <path
                d="M12 3a9 9 0 0 1 9 9"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
          )}
          <strong>
            {offers.length === 1 ? "1 ofertă" : `${offers.length} oferte`}
          </strong>
          {status && <> · {status}</>}
          {remove && <span onClick={(e) => e.preventDefault()}>{remove}</span>}
        </>
      }
      title={
        [piece.pieceName, piece.code, piece.brand]
          .filter(Boolean)
          .join(" · ") || "Piesă"
      }
    >
      <div className="piece">
        <dl>
          {FIELDS.map(([key, label]) => (
            <div key={key} style={{ display: "contents" }}>
              <dt>{label}</dt>
              <dd>{piece[key] || "—"}</dd>
            </div>
          ))}
        </dl>
        {piece.identification && <SoloEvidence value={piece.identification} />}
        {editable && (
          <div className="edit-row">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => {
                setDraft(piece);
                setEditing(true);
              }}
            >
              Editează
            </button>
          </div>
        )}
        <Collapse open title={`Compară ofertele (${offers.length})`}>
          <OffersComparison runGuid={runGuid} offers={offers} />
          {fullsd && pieceGuid && <JobQuote runGuid={runGuid} pieceGuid={pieceGuid} code={code} offers={offers} />}
        </Collapse>
        <Collapse title="Jurnale și rezultate pe furnizor">
          <Tabs
            idPrefix={`${runGuid}-${pieceGuid ?? piece.code}-suppliers`}
            tabIndex={Math.min(supplierTab, suppliers.length - 1)}
            tabIndexChanged={setSupplierTab}
          >
            {suppliers.map((s) => (
              <Tab key={s.siteId} title={s.name}>
                <p className="note">Termeni: {s.terms.join(", ")}</p>
                <Tabs
                  idPrefix={`${runGuid}-${pieceGuid ?? piece.code}-${s.siteId}`}
                  tabIndex={inner[s.siteId] ?? 0}
                  tabIndexChanged={(i) => setInner({ ...inner, [s.siteId]: i })}
                >
                  <Tab title={`Rezultate (${s.resultCount})`}>{s.results}</Tab>
                  <Tab title={`Jurnal (${s.log.length})`}>
                    {s.log.length === 0 ? (
                      <p className="note">Nicio înregistrare încă.</p>
                    ) : (
                      <div className="log">
                        <ol>
                          {s.log.map((entry, i) => (
                            <li
                              key={i}
                              className={
                                entry.level === "info" ? "" : entry.level
                              }
                            >
                              <time>
                                {new Date(entry.at).toLocaleTimeString("ro-RO")}
                              </time>{" "}
                              {entry.message}
                            </li>
                          ))}
                        </ol>
                        <div className="job-actions center">
                          <ClearLogButton
                            runGuid={runGuid}
                            pieceName={piece.pieceName}
                            pieceGuid={pieceGuid}
                            siteId={s.siteId}
                            code={code}
                            disabled={busy}
                          />
                        </div>
                      </div>
                    )}
                  </Tab>
                </Tabs>
              </Tab>
            ))}
          </Tabs>
        </Collapse>
        {actions}
        <ModalDlg
          title={`Editează: ${piece.pieceName || piece.code}`}
          isOpen={editing}
          setIsOpen={setEditing}
          onAccept={save}
          acceptDisabled={!(draft.pieceName.trim() || draft.code.trim())}
        >
          <div className="piece-fields">
            {FIELDS.map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  maxLength={200}
                  value={draft[key]}
                  onChange={(e) =>
                    setDraft({ ...draft, [key]: e.target.value })
                  }
                />
              </label>
            ))}
          </div>
          {error && <p role="alert">Nu am putut salva modificările.</p>}
        </ModalDlg>
      </div>
    </Collapse>
  );
}
