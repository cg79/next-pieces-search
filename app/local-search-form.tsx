"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import AgentToggle from "./agent-toggle";
import Checkbox from "./checkbox";
import AddPieceModal, { type NewPiece } from "./add-piece-modal";
import SoloEvidence from "./solo-evidence";
import SoloCatalog from "./solo-catalog";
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
  const [context, setContext] = useState({ vin: "", vehicleLabel: "", workOrder: "" });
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
    const invalid = pieces.find((p) => !p.pieceName.trim() && !p.code.trim());
    if (invalid) {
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
        body: JSON.stringify({ ...context, pieces: pieces.map(({ id: _id, ...piece }) => piece), sites: selected, useAiAgent, dismantlersFirst }),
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
        {([["vin", "VIN"], ["vehicleLabel", "Vehicul"], ["workOrder", "Lucrare / număr comandă"]] as const).map(([key, label]) => <label key={key}>{label}<input maxLength={200} value={context[key]} onChange={(e) => { setContext({ ...context, [key]: e.target.value }); if (key === "vin") setPieces((rows) => rows.map((row) => ({ ...row, identification: undefined }))); }} /></label>)}
      </div>
      <SoloCatalog code={code} vin={context.vin} selectedCodes={pieces.map((p) => p.code)} disabled={busy || pieces.length >= 20}
        onApply={(vehicleLabel) => setContext((current) => ({ ...current, vehicleLabel }))}
        onAdd={(piece) => {
          if (busy || pieces.length >= 20) return false;
          setPieces((rows) => [...rows, { ...piece, id: crypto.randomUUID() }]);
          return true;
        }} />
      <p className="note">O singură căutare pentru lista lucrării, până la 20 de piese. VIN-ul este context; compatibilitatea se verifică separat.</p>
      <div className="add-piece-row">
        <button type="button" className="secondary small" disabled={busy || pieces.length >= 20} onClick={() => setAdding(true)}>Adaugă piesă</button>
        {!pieces.length && <span className="note">Nicio piesă adăugată. Folosește „Adaugă piesă”.</span>}
      </div>
      {pieces.map((piece, index) => <fieldset className="piece-row" key={piece.id} disabled={busy}>
        <legend>Piesa {index + 1}</legend><div className="piece-fields">
          {([["pieceName", "Piesă"], ["code", "Cod"], ["brand", "Marcă"]] as const).map(([key, label]) => <label key={key}>{label} {index + 1}<input id={key === "pieceName" ? `piece-name-${piece.id}` : undefined} maxLength={200} value={piece[key]} onChange={(e) => setPieces((rows) => rows.map((row) => row.id === piece.id ? { ...row, [key]: e.target.value, identification: key === "code" ? undefined : row.identification } : row))} /></label>)}
        </div>
        {piece.identification && <SoloEvidence value={piece.identification} />}
        {<button type="button" className="secondary" onClick={() => setPieces((rows) => rows.filter((row) => row.id !== piece.id))}>Elimină piesa {index + 1}</button>}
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
