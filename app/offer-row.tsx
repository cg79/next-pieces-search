import { matchLabel, priceBasis, type Offer } from "../lib/offers";
import Checkbox from "./checkbox";
const money = new Intl.NumberFormat("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// One row of the offers table: supplier, product and match, price, stock and delivery, link.
export default function OfferRow({ offer, selected, onSelect, preferred, cheapest }: { offer: Offer; selected: boolean; onSelect: (on: boolean) => void; preferred: boolean; cheapest: boolean }) {
  return (
    <tr className={[selected && "is-selected", cheapest && "is-cheapest"].filter(Boolean).join(" ") || undefined}>
      <td><Checkbox checked={selected} onChange={onSelect}><span className="sr-only">Selectează {offer.code || offer.name}</span></Checkbox></td>
      <td>
        <strong>{offer.code || "Cod necunoscut"}</strong>
        <span>{offer.brand || "Marcă necunoscută"} · {offer.name}</span>
        <span className="offer-supplier">{offer.supplier}{preferred && <small className="offer-tag exact">Preferat</small>}</span>
        <small className={`offer-tag ${offer.match}`}>{matchLabel[offer.match]}</small>
      </td>
      <td className="offer-price">
        {offer.price === null ? <span className="muted">Preț necunoscut</span> : <strong>{money.format(offer.price)} <em>{offer.currency}</em></strong>}
        <small>{priceBasis(offer)}</small>
        {cheapest && <small className="offer-tag exact">Preț minim în grup</small>}
      </td>
      <td>
        <span className={`stock-pill ${offer.stock ? "in" : "ask"}`}>{offer.stock ? `În stoc${offer.qty === null ? "" : ` (${offer.qty})`}` : "Stoc de confirmat"}</span>
        <small>{offer.delivery ?? "Livrare necunoscută"}</small>
      </td>
      <td><time dateTime={new Date(offer.checkedAt).toISOString()}>{new Date(offer.checkedAt).toLocaleString("ro-RO")}</time></td>
      <td>{offer.url ? <a className="offer-link" href={offer.url} target="_blank" rel="noreferrer">Deschide</a> : <span className="muted">Fără link</span>}</td>
    </tr>
  );
}
