"use client";
import { useEffect, useMemo, useState } from "react";
import { compareOffers, deliveryDays, matchLabel, normalizeBrand, priceBasis, type Offer } from "../lib/offers";
import { defaultPreferences, parsePreferences, PREFERENCES_KEY } from "../lib/workshop";
import { useQuote } from "./use-quote";
import Checkbox from "./checkbox";
import Select from "./select";
export default function OffersComparison({ offers, runGuid }: { offers: Offer[]; runGuid: string }) {
  const [brand, setBrand] = useState("");
  const [supplier, setSupplier] = useState("");
  const [stock, setStock] = useState(false);
  const [exact, setExact] = useState(false);
  const [days, setDays] = useState("");
  const [preferences, setPreferences] = useState(defaultPreferences);
  const { selection, update, error } = useQuote(runGuid);
  useEffect(() => { try {
    const saved = parsePreferences(JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? "null"));
    setPreferences(saved); setStock(saved.inStock); setDays(saved.maxDays === null ? "" : String(saved.maxDays));
  } catch {} }, []);
  const shown = useMemo(() => offers.filter((o) => (!stock || o.stock) && (!exact || o.match === "exact") &&
    (!brand || normalizeBrand(o.brand) === brand) && (!supplier || o.siteId === supplier) &&
    (days === "" || (deliveryDays(o.delivery) !== null && deliveryDays(o.delivery)! <= Number(days))))
    .sort((a, b) => {
      const rank = { exact: 0, other_brand: 1, review: 2 };
      return rank[a.match] - rank[b.match] ||
        Number(preferences.brands.includes(normalizeBrand(b.brand))) - Number(preferences.brands.includes(normalizeBrand(a.brand))) ||
        Number(preferences.suppliers.includes(b.siteId)) - Number(preferences.suppliers.includes(a.siteId)) || compareOffers(a, b);
    }), [offers, stock, exact, brand, supplier, days, preferences]);
  const brandOptions = [{ value: "", label: "Toate mărcile" }, ...[...new Set(offers.map((o) => normalizeBrand(o.brand)).filter(Boolean))].sort().map((b) => ({ value: b, label: b }))];
  const supplierOptions = [{ value: "", label: "Toți furnizorii" }, ...[...new Map(offers.map((o) => [o.siteId, o.supplier])).entries()].map(([id, name]) => ({ value: id, label: name }))];
  return <section className="offer-comparison" aria-label="Compară ofertele">
    <h3>Compară ofertele <small>({offers.length})</small></h3>
    <p className="note">Codul exact nu confirmă compatibilitatea cu vehiculul. Prețurile sunt grupate după cod, marcă, monedă și TVA; ambalarea și transportul se verifică la furnizor.</p>
    <div className="offer-filters">
      <Checkbox checked={stock} onChange={setStock}>În stoc</Checkbox>
      <Checkbox checked={exact} onChange={setExact}>Doar cod exact</Checkbox>
      <div className="select-field"><span>Marcă</span><Select ariaLabel="Marcă" value={brand} onChange={setBrand} options={brandOptions} /></div>
      <div className="select-field"><span>Furnizor</span><Select ariaLabel="Furnizor" value={supplier} onChange={setSupplier} options={supplierOptions} /></div>
      <label>Livrare în maximum zile<input type="number" min={0} max={365} value={days} onChange={(e) => setDays(e.target.value)} placeholder="Oricând" /></label>
      <button type="button" className="secondary" onClick={() => { setBrand(""); setSupplier(""); setStock(false); setExact(false); setDays(""); }}>Resetează filtrele</button>
    </div>
    {days !== "" && <p className="note">Filtrul de livrare exclude ofertele fără un termen explicit în zile sau ore.</p>}
    <p role="status">{shown.length} din {offers.length} oferte afișate.</p>
    {shown.length ? <div className="table-scroll"><table className="offers-table"><thead><tr><th>Deviz</th><th>Furnizor</th><th>Produs și potrivire</th><th>Preț afișat</th><th>Stoc și livrare</th><th>Verificat</th><th>Ofertă</th></tr></thead><tbody>
      {shown.map((offer) => {
        const same = shown.filter((o) => o.productKey === offer.productKey && priceBasis(o) === priceBasis(offer) && o.price !== null);
        const cheapest = offer.price !== null && offer.brand && offer.currency && offer.vat !== null && new Set(same.map((o) => o.siteId)).size > 1 && offer.price === Math.min(...same.map((o) => o.price!));
        return <tr key={offer.id}><td><Checkbox checked={!!selection[offer.id]} onChange={(on) => update(offer.id, on ? 1 : 0)}><span className="sr-only">Selectează {offer.code || offer.name}</span></Checkbox></td>
          <td>{offer.supplier}{preferences.suppliers.includes(offer.siteId) && <small className="offer-tag">Preferat</small>}</td>
          <td><strong>{offer.code || "Cod necunoscut"}</strong><span>{offer.brand || "Marcă necunoscută"} · {offer.name}</span><small className={`offer-tag ${offer.match}`}>{matchLabel[offer.match]}</small></td>
          <td><strong>{offer.price === null ? "Preț necunoscut" : new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 2 }).format(offer.price)}</strong><small>{priceBasis(offer)}</small>{cheapest && <small className="offer-tag exact">Preț minim în grup</small>}</td>
          <td>{offer.stock ? `În stoc${offer.qty === null ? "" : ` (${offer.qty})`}` : "Stoc de confirmat"}<small>{offer.delivery ?? "Livrare necunoscută"}</small></td>
          <td><time dateTime={new Date(offer.checkedAt).toISOString()}>{new Date(offer.checkedAt).toLocaleString("ro-RO")}</time></td>
          <td>{offer.url ? <a href={offer.url} target="_blank" rel="noreferrer">Deschide</a> : "Fără link"}</td></tr>;
      })}
    </tbody></table></div> : <p className="note">{offers.length ? "Nicio ofertă nu corespunde filtrelor." : "Ofertele vor apărea aici pe măsură ce furnizorii sunt verificați."}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
