"use client";
import { useEffect, useRef, useState } from "react";
import type { SoloDecodeResult, SoloSearchResult, SoloUsage, SoloPart, SoloDiagramsResult, SoloDiagramResult, SoloSelection } from "../lib/solocatalog-types";
import type { NewPiece } from "./add-piece-modal";
import SoloEvidence from "./solo-evidence";
const messages: Record<string, string> = {
  INVALID_VIN: "Introdu un VIN de 17 caractere, fără I, O sau Q.", INVALID_PART_QUERY: "Introdu denumirea sau codul piesei (maximum 80 de caractere).",
  INVALID_DIAGRAM: "Schema selectată nu este validă.", INVALID_API_KEY: "Verifică formatul cheii SoloCatalog.", SOLO_NOT_CONFIGURED: "Configurează cheia SoloCatalog pentru acest calculator.",
  SOLO_AUTH_FAILED: "SoloCatalog a respins cheia. Verifică dacă este activă.", SOLO_QUOTA_EXHAUSTED: "Cota SoloCatalog este epuizată sau este necesar un abonament activ.",
  SOLO_RATE_LIMITED: "Limita de cereri SoloCatalog a fost atinsă. Așteaptă înainte să reîncerci.", SOLO_NOT_FOUND: "Vehiculul sau schema nu sunt disponibile în catalog.",
  SOLO_INVALID_RESPONSE: "SoloCatalog a returnat un răspuns incomplet. Nu am presupus datele lipsă.", SOLO_TIMEOUT: "SoloCatalog nu a răspuns la timp. Poți reîncerca manual.",
  SOLO_UNAVAILABLE: "SoloCatalog nu este disponibil momentan.", SOLO_IMAGE_UNAVAILABLE: "Imaginea schemei nu este disponibilă. Lista de repere poate fi verificată separat.",
  NOT_AUTHORIZED: "Reîncarcă pagina pentru a reface asocierea locală.",
};
function Bilingual({ original, romanian }: { original: string; romanian?: string }) {
  return <>{romanian || original}{romanian && romanian !== original ? <small>Original: {original}</small> : !romanian && original ? <small>Text original · traducere indisponibilă</small> : null}</>;
}
export default function SoloCatalog({ code, vin, onApply, onAdd, selectedCodes = [], disabled = false }: {
  code: string; vin: string; onApply: (label: string) => void; onAdd: (piece: NewPiece) => boolean; selectedCodes?: string[]; disabled?: boolean;
}) {
  const [configured, setConfigured] = useState<boolean | null>(null), [apiKey, setApiKey] = useState(""), [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [decoded, setDecoded] = useState<SoloDecodeResult | null>(null), [search, setSearch] = useState<SoloSearchResult | null>(null);
  const [diagrams, setDiagrams] = useState<SoloDiagramsResult | null>(null), [diagram, setDiagram] = useState<SoloDiagramResult | null>(null);
  const [image, setImage] = useState(""), [imageError, setImageError] = useState(""), [position, setPosition] = useState("");
  const [quota, setQuota] = useState<SoloUsage | null>(null);
  const added = selectedCodes;
  const active = useRef<{ controller: AbortController; action: string } | null>(null);
  async function response(body: Record<string, unknown>, signal?: AbortSignal) {
    const result = await fetch("/api/solocatalog", { method: "POST", credentials: "omit", signal, headers: { "Content-Type": "application/json", "X-Parts-Local-Code": code }, body: JSON.stringify(body) });
    if (!result.ok) { const data = await result.json(); throw new Error(messages[data.error] ?? "Nu am putut finaliza cererea SoloCatalog."); }
    return result;
  }
  async function post(body: Record<string, unknown>, signal?: AbortSignal) { return (await response(body, signal)).json(); }
  useEffect(() => {
    const controller = new AbortController();
    void post({ action: "status" }, controller.signal).then((data) => { if (!controller.signal.aborted) setConfigured(data.configured === true); }).catch(() => {
      if (!controller.signal.aborted) { setConfigured(false); setError("Nu am putut verifica configurarea. Reîncarcă pagina."); }
    }); return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);
  useEffect(() => {
    active.current?.controller.abort(); setBusy(null); setDecoded(null); setSearch(null); setDiagrams(null); setDiagram(null); setImage(""); setImageError(""); setPosition(""); setError(""); setNotice(""); setQuota(null);
    return () => active.current?.controller.abort();
  }, [vin]);
  useEffect(() => { if (active.current && ["search", "diagrams"].includes(active.current.action)) { active.current.controller.abort(); setBusy(null); } setSearch(null); setDiagrams(null); setNotice(""); }, [query]);
  useEffect(() => () => { if (image) URL.revokeObjectURL(image); }, [image]);
  async function run(action: "decode" | "search" | "diagrams" | "diagram" | "configure" | "disconnect", figure?: string) {
    active.current?.controller.abort(); const controller = new AbortController(); active.current = { controller, action };
    setBusy(action); setError(""); setNotice("");
    if (action === "search") setSearch(null);
    if (action === "diagrams") setDiagrams(null);
    if (action === "diagram") { setDiagram(null); setImage(""); setImageError(""); setPosition(""); }
    if (action === "decode") setDecoded(null);
    try {
      const data = await post({ action, ...(action === "configure" ? { apiKey } : { vin, query, figure }) }, controller.signal);
      if (controller.signal.aborted) return;
      if (action === "configure" || action === "disconnect") {
        setConfigured(data.configured === true); setApiKey(""); setDecoded(null); setSearch(null); setDiagrams(null); setDiagram(null); setImage(""); setQuota(null);
        setNotice(action === "configure" ? "Cheia a fost salvată criptat pe acest calculator." : "Cheia locală a fost eliminată.");
      } else {
        setQuota(data.usage);
        if (action === "decode") setDecoded(data);
        else if (action === "search") setSearch(data);
        else if (action === "diagrams") setDiagrams(data);
        else {
          setDiagram(data);
          if (data.imageAvailable) try {
            const imageResponse = await response({ action: "image", vin, figure }, controller.signal);
            const blob = await imageResponse.blob();
            if (!controller.signal.aborted) {
              setImage(URL.createObjectURL(blob));
              const number = (name: string) => { const raw = imageResponse.headers.get(name); return raw !== null && /^\d+$/.test(raw) ? Number(raw) : null; };
              setQuota({ plan: imageResponse.headers.get("X-Search-Plan"), remaining: number("X-Search-Remaining"), limit: number("X-Search-Limit"), charged: number("X-Search-Charged") });
            }
          } catch (failure) { if (!controller.signal.aborted) setImageError(failure instanceof Error ? failure.message : messages.SOLO_IMAGE_UNAVAILABLE); }
        }
      }
    } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Cererea a eșuat."); }
    finally { if (active.current?.controller === controller && !controller.signal.aborted) setBusy(null); }
  }
  function evidence(part: SoloPart, source?: SoloDiagramResult): SoloSelection {
    return { source: "solocatalog", vin: vin.trim().toUpperCase(), code: part.code, nameOriginal: part.name, nameRo: part.nameRo || "", figure: part.figure,
      callout: part.callout, quantity: part.quantity, notes: part.remark, notesRo: part.notesRo || "", productionStart: part.productionStart || "", productionEnd: part.productionEnd || "",
      conditionCode: part.conditionCode || "", conditions: part.conditions || [], fitment: part.fitment, release: source?.release || decoded?.vehicle.catalogueRelease || "", capturedAt: source?.fetchedAt || search?.fetchedAt || new Date().toISOString() };
  }
  function add(part: SoloPart, source?: SoloDiagramResult) {
    if (onAdd({ pieceName: part.nameRo || part.name, code: part.code, brand: "", identification: evidence(part, source) })) {
      setNotice(`Codul ${part.code} a fost adăugat cu schema, poziția și condițiile sursei.`);
    } else setError("Ai atins limita de 20 de piese.");
  }
  function table(parts: SoloPart[], source?: SoloDiagramResult) {
    return <div className="table-scroll"><table className="solo-parts"><thead><tr><th>Cod OE și piesă</th><th>Schemă / poziție</th><th>Compatibilitate și condiții</th><th>Listă de căutare</th></tr></thead><tbody>
      {parts.map((part, index) => <tr key={`${part.code}-${part.figure}-${index}`} className={source && position === part.callout ? "solo-selected" : undefined}>
        <td><strong>{part.code}</strong><br /><Bilingual original={part.name} romanian={part.nameRo} /></td>
        <td>{source ? <button type="button" className="secondary small" onClick={() => setPosition(position === part.callout ? "" : part.callout)}>Poziția {part.callout || "—"}</button> : part.figure ? <button type="button" className="secondary small" disabled={!!busy} onClick={() => void run("diagram", part.figure)}>Deschide schema {part.figure}</button> : "—"}<br />{part.figure} / {part.callout || "—"}<br />Cantitate indicată: {part.quantity || "—"}</td>
        <td>{part.fitment === "vin-confirmed" ? "Confirmată de furnizor în contextul VIN-ului" : "Candidat din catalog — verifică"}<SoloEvidence value={evidence(part, source)} /></td>
        <td><button type="button" className="secondary small" disabled={disabled || !!busy || added.includes(part.code)} onClick={() => add(part, source)}>{added.includes(part.code) ? "Adăugat" : "Adaugă codul"}</button></td>
      </tr>)}
    </tbody></table></div>;
  }
  const vehicle = decoded?.vehicle, label = vehicle ? [vehicle.manufacturer, vehicle.model, vehicle.year].filter(Boolean).join(" ") : "";
  const fields = vehicle ? [["Vehicul", label], ["Cod model", vehicle.modelCode], ["Motor", vehicle.engineCode], ["Caroserie", vehicle.body === "Saloon" ? "Sedan (Saloon)" : vehicle.body],
    ["Piață", vehicle.market], ["Transmisie", vehicle.transmission === "Automatic or manual (not fixed by the ETK vehicle type)" ? "Automată sau manuală; tipul ETK nu stabilește transmisia." : vehicle.transmission],
    ["Lună producție indicată", vehicle.productionMonth], ["Interval producție indicat", [vehicle.productionStart, vehicle.productionEnd].filter(Boolean).join(" – ")], ["Poziție volan", vehicle.steering === "L" ? "Stânga (L)" : vehicle.steering], ["Sursă catalog", vehicle.source], ["Ediție catalog", vehicle.catalogueRelease]].filter(([, value]) => value) : [];
  return <section className="solo-catalog" aria-label="Identificare și piese OE SoloCatalog" onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault(); }}>
    <h3>Identificare și piese OE · SoloCatalog</h3>
    <p className="note">Acțiunile trimit VIN-ul și termenul către SoloCatalog și consumă cota contului. Traducerile necunoscute folosesc Claude Code; trimitem numai textele de tradus. Originalele rămân disponibile. Nu se plasează comenzi.</p>
    <details className="solo-settings"><summary>{configured ? "Cheie configurată · modifică setările" : configured === null ? "Se verifică configurarea…" : "Configurează cheia SoloCatalog"}</summary>
      <label>Cheie API SoloCatalog<input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} maxLength={220} placeholder="Introdu o cheie nouă pentru salvare" /></label>
      <div className="solo-controls"><button type="button" className="secondary small" disabled={!!busy || !apiKey.trim()} onClick={() => void run("configure")}>Salvează cheia</button>{configured && <button type="button" className="secondary small" disabled={!!busy} onClick={() => void run("disconnect")}>Elimină cheia locală</button>}</div>
      <p className="note">Cheia rămâne criptată local și este folosită numai de server.</p></details>
    <div className="solo-controls"><button type="button" className="secondary" disabled={!!busy || !configured || !vin.trim()} onClick={() => void run("decode")}>{busy === "decode" ? "Se identifică…" : "Identifică VIN cu SoloCatalog"}</button></div>
    {quota && <p className="note">Cotă raportată{quota.plan ? ` (${quota.plan})` : ""}: {quota.remaining ?? "?"} / {quota.limit ?? "?"} rămase · ultima cerere: {quota.charged ?? "?"} unități. Unele acțiuni folosesc mai multe cereri; contorizarea diferă între trial și abonamente.</p>}
    {vehicle && <div className="solo-vehicle" aria-live="polite"><dl>{fields.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      <details><summary>Identificare originală a sursei</summary><p>{vehicle.transmission}</p><p>{vehicle.specificationStatus} · {vehicle.catalogueResolutionStatus}</p></details>
      <p className="note">Identificarea nu confirmă toate opțiunile din fabrică. Intervalul de producție nu este o dată exactă de fabricație.</p><button type="button" className="secondary small" onClick={() => onApply(label)}>Folosește „{label}” în câmpul Vehicul</button></div>}
    <div className="solo-controls"><label>Piesă OE — denumire sau cod<input value={query} onChange={(e) => setQuery(e.target.value)} maxLength={80} placeholder="De exemplu: conductă frână" /></label>
      <button type="button" className="secondary" disabled={!!busy || !configured || !vin.trim() || !query.trim()} onClick={() => void run("search")}>{busy === "search" ? "Se caută…" : "Caută piese OE"}</button>
      <button type="button" className="secondary" disabled={!!busy || !configured || !vin.trim()} onClick={() => void run("diagrams")}>{busy === "diagrams" ? "Se încarcă schemele…" : query.trim() ? "Caută scheme" : "Vezi schemele"}</button></div>
    <p className="note">Poți scrie în română sau engleză. Codurile OE sunt păstrate exact. Verifică schema și condițiile: o potrivire după denumire poate fi un suport sau accesoriu.</p>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {diagrams && <div aria-live="polite"><h4>Scheme găsite: {diagrams.total}{diagrams.total > diagrams.diagrams.length ? ` · afișate ${diagrams.diagrams.length}; restrânge termenul` : ""}</h4>
      <ul className="solo-diagrams">{diagrams.diagrams.map((d) => <li key={d.id}><button type="button" className="secondary" disabled={!!busy} onClick={() => void run("diagram", d.id)}><Bilingual original={d.name} romanian={d.nameRo} /> · {d.id}</button></li>)}</ul>{!diagrams.total && <p>Nu am găsit scheme pentru acest termen. Încearcă un termen mai general.</p>}</div>}
    {busy === "diagram" && <p role="status">Se încarcă schema și traducerile…</p>}
    {diagram && <div className="solo-diagram-detail" aria-live="polite"><h4><Bilingual original={diagram.name} romanian={diagram.nameRo} /> · {diagram.id}</h4>
      <p className="note">VIN {diagram.vin} · {diagram.source} · ediția {diagram.release || "neprecizată"}. Alege o poziție din imagine sau tabel. Mai multe coduri pe aceeași poziție necesită verificarea condițiilor.</p>
      {image ? <div className="solo-drawing"><img src={image} alt={`Schema ${diagram.id}: ${diagram.nameRo || diagram.name}`} onError={() => { setImage(""); setImageError(messages.SOLO_IMAGE_UNAVAILABLE); }} />
        {diagram.callouts.map((point, index) => <button key={index} type="button" className={`solo-callout ${position === point.callout ? "active" : ""}`} style={{ left: `${point.xPercent}%`, top: `${point.yPercent}%` }} aria-label={`Selectează poziția ${point.callout}`} onClick={() => setPosition(position === point.callout ? "" : point.callout)}>{point.callout}</button>)}</div> : <p className="note">{imageError || (diagram.imageAvailable && busy ? "Se încarcă imaginea…" : "Sursa nu oferă o imagine disponibilă prin acest flux.")}</p>}
      {position && <p>Poziția evidențiată: {position} <button type="button" className="secondary small" onClick={() => setPosition("")}>Arată toate pozițiile</button></p>}
      {table(diagram.parts, diagram)}{!diagram.parts.length && <p>Schema nu conține repere disponibile.</p>}
    </div>}
    {search && <div aria-live="polite"><h4>{search.total} rezultate pentru „{search.query}”</h4>{search.translatedQuery && search.translatedQuery !== search.query && <p className="note">Termen trimis catalogului: {search.translatedQuery}</p>}
      <p className="note">„Candidat din catalog” necesită verificare. Deschide schema înainte să alegi piesa; lista completă poate avea condiții suplimentare.</p>{table(search.parts)}{!search.parts.length && <p>Nu am găsit piese. Încearcă și căutarea în scheme.</p>}</div>}
    {(vehicle || search || diagram) && <p><a href={`https://solocatalog.com/?vin=${encodeURIComponent(vin.trim().toUpperCase())}`} target="_blank" rel="noreferrer">Deschide catalogul SoloCatalog pentru verificare</a></p>}
  </section>;
}
