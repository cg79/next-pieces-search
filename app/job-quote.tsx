"use client";
import { useState } from "react";
import type { Offer } from "../lib/offers";
import { quoteCsv, quoteTotals } from "../lib/workshop";
import { useQuote } from "./use-quote";
export default function JobQuote({ offers, runGuid }: { offers: Offer[]; runGuid: string }) {
  const { selection, update, clear, error } = useQuote(runGuid);
  const [message, setMessage] = useState("");
  const chosen = offers.filter((o) => selection[o.id]);
  const stale = Object.keys(selection).filter((id) => !offers.some((o) => o.id === id)).length;
  const totals = quoteTotals(offers, selection);
  const csv = () => quoteCsv(offers, selection);
  return <section className="quote-summary" aria-label="Selecție pentru deviz">
    <h3>Selecție pentru deviz ({chosen.length})</h3>
    <p className="note">Selecția rămâne în acest browser. Confirmă piesa, prețul și ambalarea înainte de comandă.</p>
    {stale > 0 && <p role="status">{stale} selecții vechi nu mai sunt în ofertele curente și nu intră în total sau export.</p>}
    {chosen.map((offer) => <div className="quote-line" key={offer.id}><span>{offer.code} · {offer.brand} · {offer.supplier}</span><label>Cantitate pentru {offer.code}<input type="number" min={1} max={9999} step={1} value={selection[offer.id]} onChange={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n > 0 && n <= 9999) update(offer.id, n); }} /></label><button type="button" className="secondary" onClick={() => update(offer.id, 0)}>Elimină</button></div>)}
    {totals.map((group) => <p key={group.basis}><strong>Subtotal cunoscut: {group.total.toFixed(2)} {group.basis}</strong>{group.unknown > 0 && ` + ${group.unknown} produse cu preț sau bază de calcul necunoscute`}</p>)}
    <div className="actions"><button type="button" disabled={!chosen.length} onClick={() => {
      const url = URL.createObjectURL(new Blob([csv()], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a"); a.href = url; a.download = `deviz-${runGuid}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    }}>Exportă CSV</button><button type="button" className="secondary" disabled={!chosen.length} onClick={async () => {
      try { await navigator.clipboard.writeText(csv()); setMessage("Selecția a fost copiată."); } catch { setMessage("Copierea nu este permisă. Folosește exportul CSV."); }
    }}>Copiază selecția</button><button type="button" className="secondary" disabled={!Object.keys(selection).length} onClick={clear}>Golește selecția</button></div>
    {(message || error) && <p role="status">{message || error}</p>}
  </section>;
}
