import type { Offer } from "../lib/offers";
// One chosen offer: what it is on the left, quantity and line total on the right.
export default function QuoteLine({ offer, qty, onQty, onRemove }: { offer: Offer; qty: number; onQty: (qty: number) => void; onRemove: () => void }) {
  const priced = offer.price !== null && !!offer.currency;
  return (
    <li className="quote-line">
      <div className="quote-what">
        <strong>{offer.code}</strong>
        <span>{[offer.brand, offer.supplier].filter(Boolean).join(" · ")}</span>
        {offer.name && <small>{offer.name}</small>}
      </div>
      <div className="quote-price">
        {priced ? <>{offer.price!.toFixed(2)} {offer.currency}{offer.vat === true ? " cu TVA" : offer.vat === false ? " fără TVA" : ""}</> : "preț necunoscut"}
      </div>
      <label className="quote-qty">
        <span>Cantitate pentru {offer.code}</span>
        <input type="number" min={1} max={9999} step={1} value={qty} onChange={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n > 0 && n <= 9999) onQty(n); }} />
      </label>
      <button type="button" className="secondary quote-remove" aria-label={`Elimină ${offer.code}`} title="Elimină" onClick={onRemove}>×</button>
    </li>
  );
}
