import type { SoloSelection } from "../lib/solocatalog-types";
export default function SoloEvidence({ value }: { value: SoloSelection }) {
  return <details className="solo-evidence"><summary>Date de identificare SoloCatalog · schema {value.figure || "neprecizată"} · poziția {value.callout || "—"}</summary>
    <dl><div><dt>VIN la identificare</dt><dd>{value.vin}</dd></div><div><dt>Denumire originală</dt><dd>{value.nameOriginal}</dd></div>
      <div><dt>Compatibilitate declarată de sursă</dt><dd>{value.fitment === "vin-confirmed" ? "Confirmată de furnizor în contextul VIN-ului" : "Candidat din catalog; necesită verificare"}</dd></div>
      {value.release && <div><dt>Ediție catalog</dt><dd>{value.release}</dd></div>}
      {value.productionStart && <div><dt>Producție de la</dt><dd>{value.productionStart}</dd></div>}
      {value.productionEnd && <div><dt>Producție până la</dt><dd>{value.productionEnd}</dd></div>}
      {value.conditionCode && <div><dt>Cod condiție (original)</dt><dd>{value.conditionCode}</dd></div>}
      <div><dt>Cantitate indicată</dt><dd>{value.quantity || "neprecizată"}</dd></div></dl>
    {value.notesRo && <p>{value.notesRo}</p>}{value.notes && <p className="note">Note originale: {value.notes}</p>}
    {value.conditions.map((c, i) => <p key={i}><strong>{c.label}:</strong> {c.value}</p>)}
    {!value.notes && !value.conditions.length && !value.conditionCode && <p className="note">Sursa nu a furnizat condiții suplimentare de montaj.</p>}
    <p className="note">Identificat la {new Date(value.capturedAt).toLocaleString("ro-RO")}. Traducerea este orientativă; verifică notele originale și poziția din schemă. Cantitatea nu este cantitatea comandată.</p>
  </details>;
}
