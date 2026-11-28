"use client";
import { useState } from "react";
import type { Offer } from "../lib/offers";
import { quoteCsv, quoteTotals } from "../lib/workshop";
import { useQuote } from "./use-quote";
import QuoteLine from "./quote-line";
export default function JobQuote({ offers, runGuid, pieceGuid, code }: { offers: Offer[]; runGuid: string; pieceGuid: string; code: string }) {
  const { selection, update, error } = useQuote(runGuid);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const send = async () => {
    setSending(true);
    setMessage("");
    try {
      const response = await fetch("/api/estimate", {
        method: "POST", credentials: "omit",
        headers: { "Content-Type": "application/json", "X-Parts-Local-Code": code },
        body: JSON.stringify({ runGuid, pieceGuid, offers: chosen.map((o) => ({ siteId: o.siteId, code: o.code, quantity: selection[o.id] })) }),
      });
      const result = (await response.json().catch(() => ({}))) as { added?: number; created?: boolean; error?: string };
      if (!response.ok) setMessage(result.error === "NO_WORK_ORDER" ? "Piesa nu are o lucrare în FullSD, deci nu are deviz." : "Nu am putut trimite în deviz. Încearcă din nou.");
      else setMessage(`${result.added ? `${result.added} linii adăugate` : "Ofertele erau deja în deviz"}${result.created ? " (deviz creat)" : ""}.`);
    } catch { setMessage("Nu am putut trimite în deviz. Încearcă din nou."); }
    setSending(false);
  };
  const chosen = offers.filter((o) => selection[o.id]);
  const totals = quoteTotals(offers, selection);
  const csv = () => quoteCsv(offers, selection);
  return <section className="quote-summary" aria-label="Selecție pentru deviz">
    <header className="quote-head"><h3>Selecție pentru deviz</h3><span className="quote-count">{chosen.length}</span></header>
    <p className="note">„Trimite în deviz” adaugă ofertele alese la devizul mașinii din FullSD (îl creează dacă lipsește). Confirmă piesa, prețul și ambalarea înainte de comandă.</p>
    {chosen.length ? <ul className="quote-lines">{chosen.map((offer) => <QuoteLine key={offer.id} offer={offer} qty={selection[offer.id]} onQty={(n) => update(offer.id, n)} onRemove={() => update(offer.id, 0)} />)}</ul> : <p className="quote-empty">Nicio ofertă selectată. Alege ofertele din tabelul de mai sus.</p>}
    {!!totals.length && <div className="quote-totals">{totals.map((group) => <p key={group.basis}><strong>Subtotal cunoscut: {group.total.toFixed(2)} {group.basis}</strong>{group.unknown > 0 && <small>+ {group.unknown} produse cu preț sau bază de calcul necunoscute</small>}</p>)}</div>}
    <div className="quote-actions"><button type="button" disabled={!chosen.length || sending} onClick={send}>Trimite în deviz</button><button type="button" className="secondary" disabled={!chosen.length} onClick={() => {
      const url = URL.createObjectURL(new Blob([csv()], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a"); a.href = url; a.download = `deviz-${runGuid}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    }}>Exportă CSV</button><button type="button" className="secondary" disabled={!chosen.length} onClick={async () => {
      try { await navigator.clipboard.writeText(csv()); setMessage("Selecția a fost copiată."); } catch { setMessage("Copierea nu este permisă. Folosește exportul CSV."); }
    }}>Copiază selecția</button><button type="button" className="secondary" disabled={!chosen.length} onClick={() => chosen.forEach((o) => update(o.id, 0))}>Golește selecția</button></div>
    {(message || error) && <p role="status">{message || error}</p>}
  </section>;
}
