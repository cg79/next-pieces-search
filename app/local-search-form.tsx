"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import AgentToggle from "./agent-toggle";
import Checkbox from "./checkbox";
import AddPieceModal, { type NewPiece } from "./add-piece-modal";
import SoloEvidence from "./solo-evidence";
import SoloCatalog, { messages, soloEvidence } from "./solo-catalog";
import type { SoloSearchResult } from "../lib/solocatalog-types";
interface Site {
  id: string;
  name: string;
  ready: boolean;
  aiOnly?: boolean;
  dismantler?: boolean;
}
export default function LocalSearchForm({
  code,
  sites,
  ready,
  agentReady,
}: {
  code: string;
  sites: Site[];
  ready: boolean;
  agentReady: boolean;
}) {
  const router = useRouter();
    const [pieces, setPieces] = useState<(NewPiece & { id: string })[]>([]);
  const [context, setContext] = useState({ vin: "" });
  const [selected, setSelected] = useState(
    sites.filter((site) => site.ready && (!site.aiOnly || false)).map((site) => site.id),
  );
  const [useAiAgent, setUseAiAgent] = useState(false);
  const [dismantlersFirst, setDismantlersFirst] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    let list = pieces;
    // Pieces that already have an OE code skip the catalog; name-only pieces are resolved
    // to OE codes through the VIN (when there is one), otherwise suppliers are searched by name.
    if (context.vin.trim() && pieces.some((p) => !p.code.trim() && p.pieceName.trim())) {
      setBusy(true);
      try {
        list = [];
        for (const piece of pieces) {
          if (piece.code.trim() || !piece.pieceName.trim()) { list.push(piece); continue; }
          const res = await fetch("/api/solocatalog", { method: "POST", credentials: "omit", headers: { "Content-Type": "application/json", "X-Parts-Local-Code": code }, body: JSON.stringify({ action: "search", vin: context.vin, query: piece.pieceName }) });
          const data = await res.json();
          if (!res.ok) throw new Error(messages[data.error] ?? "Căutarea în catalog a eșuat.");
          // ponytail: first 5 distinct OE codes per name; raise or add a picker if the top hits are often wrong
          const found = [...new Map((data as SoloSearchResult).parts.map((part) => [part.code, part])).values()].slice(0, 5)
            .map((part) => ({ pieceName: part.nameRo || part.name, code: part.code, brand: "", identification: soloEvidence(context.vin, part, "", data.fetchedAt), id: crypto.randomUUID() }));
          list.push(...(found.length ? found : [piece]));
        }
        list = list.slice(0, 20);
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Căutarea în catalog a eșuat.");
        setBusy(false);
        return;
      }
    }
    const invalid = list.find((p) => !p.pieceName.trim() && !p.code.trim());
    if (invalid) {
      setBusy(false);
      setError("Completează denumirea sau codul pentru fiecare piesă.");
      document.getElementById(`piece-name-${invalid.id}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/local-search", {
        method: "POST",
        credentials: "omit",
        headers: {
          "Content-Type": "application/json",
          "X-Parts-Local-Code": code,
        },
        body: JSON.stringify({ ...context, pieces: list.map(({ id: _id, ...piece }) => piece), sites: selected, useAiAgent, dismantlersFirst }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string };
        if (body.error === "AI_REQUIRED") {
          setError("Bifează „Folosește AI agent” pentru furnizorii adăugați.");
          return;
        }
        throw new Error();
      }
      setPieces([]);
      router.refresh();
    } catch {
      setError("Nu am putut porni căutarea. Verifică datele introduse.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="account-form">
      <div className="piece-fields">
        <div className="vin-line"><label>VIN<input maxLength={200} value={context.vin} onChange={(e) => { setContext({ ...context, vin: e.target.value }); setPieces((rows) => rows.map((row) => ({ ...row, identification: undefined }))); }} /></label><span id="vin-actions" /></div>
      </div>
      <div className="add-piece-row">
        <button type="button" className="secondary small" disabled={busy || pieces.length >= 20} onClick={() => setAdding(true)}>Adaugă piesă</button>
        {!pieces.length && <span className="note">Nicio piesă adăugată. Folosește „Adaugă piesă”.</span>}
      </div>
      <SoloCatalog mode="parts" code={code} vin={context.vin} selectedCodes={pieces.map((p) => p.code)} disabled={busy || pieces.length >= 20}
        onAdd={(piece) => {
          if (busy || pieces.length >= 20) return false;
          setPieces((rows) => [...rows, { ...piece, id: crypto.randomUUID() }]);
          return true;
        }} />
      {pieces.map((piece, index) => <fieldset className="piece-row" key={piece.id} disabled={busy}>
        <div className="piece-line">
          <span className="piece-no">{index + 1}.</span>
          {([["pieceName", "Piesă"], ["code", "Cod"]] as const).map(([key, label]) => <input key={key} aria-label={`${label} ${index + 1}`} placeholder={label} id={key === "pieceName" ? `piece-name-${piece.id}` : undefined} maxLength={200} value={piece[key]} onChange={(e) => setPieces((rows) => rows.map((row) => row.id === piece.id ? { ...row, [key]: e.target.value, identification: key === "code" ? undefined : row.identification } : row))} />)}
          <button type="button" className="secondary icon-button" aria-label={`Elimină piesa ${index + 1}`} title="Elimină piesa" onClick={() => setPieces((rows) => rows.filter((row) => row.id !== piece.id))}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6" /></svg>
          </button>
        </div>
        {piece.identification && <SoloEvidence value={piece.identification} />}
      </fieldset>)}
      <AddPieceModal isOpen={adding} setIsOpen={setAdding} onAdd={(piece) => {
        if (pieces.length >= 20) return false;
        setPieces((rows) => [...rows, { ...piece, id: crypto.randomUUID() }]);
        return true;
      }} />
      <div className="start-row">
        <div className="search-controls">
          <button
            type="submit"
            disabled={
              busy ||
              !pieces.length ||
              !ready ||
              (useAiAgent && !agentReady) ||
              selected.length === 0 || sites.some((site) => site.aiOnly && selected.includes(site.id) && !useAiAgent)
            }
            title={ready ? undefined : "Worker-ul local este oprit"}
          >
            {pieces.length > 1 ? `Caută ${pieces.length} piese` : "Caută"}
          </button>
          <AgentToggle checked={useAiAgent} available={agentReady} busy={busy} onChange={(enabled) => {
            setUseAiAgent(enabled);
            if (!enabled) setSelected((current) => current.filter((id) => !sites.find((site) => site.id === id)?.aiOnly));
          }} />
        </div>
        {sites.some((site) => site.dismantler) && (
          <Checkbox checked={dismantlersFirst} onChange={setDismantlersFirst}>
            Caută întâi în dezmembrări
          </Checkbox>
        )}
        <div className="site-list" role="group" aria-label="Furnizori">
          {sites.map((site) => (
            <Checkbox
              key={site.id}
              disabled={site.aiOnly && !useAiAgent}
              checked={selected.includes(site.id)}
              onChange={(on) =>
                setSelected(
                  on
                    ? [...selected, site.id]
                    : selected.filter((id) => id !== site.id),
                )
              }
            >
              {site.name}{site.aiOnly && <small> (AI)</small>}
              {!site.ready && <small> (fără cont)</small>}
            </Checkbox>
          ))}
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
