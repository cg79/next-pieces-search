"use client";
import { useEffect, useState } from "react";
import Checkbox from "./checkbox";
import { defaultPreferences, parsePreferences, PREFERENCES_KEY } from "../lib/workshop";
export default function WorkshopPreferences({ suppliers }: { suppliers: { siteId: string; name: string }[] }) {
  const [prefs, setPrefs] = useState(defaultPreferences);
  const [brands, setBrands] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => { try {
    const value = parsePreferences(JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? "null"));
    setPrefs(value); setBrands(value.brands.join(", "));
  } catch {} }, []);
  return <section className="card"><h2>Preferințe service</h2><p>Se aplică ofertelor afișate în acest browser. Codul exact are prioritate față de furnizorii sau mărcile preferate.</p>
    <form className="supplier-fields" onSubmit={(e) => { e.preventDefault(); try {
      const value = parsePreferences({ ...prefs, brands: brands.split(/[,;\n]/).map((b) => b.trim()).filter(Boolean), suppliers: prefs.suppliers.filter((id) => suppliers.some((s) => s.siteId === id)) });
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify(value)); setPrefs(value); setMessage("Preferințe salvate.");
    } catch { setMessage("Browserul nu permite salvarea preferințelor."); } }}>
      <label>Mărci preferate, separate prin virgulă<input maxLength={2000} value={brands} onChange={(e) => setBrands(e.target.value)} placeholder="MANN, ATE, BOSCH" /></label>
      <fieldset><legend>Furnizori preferați</legend><div className="site-list">{suppliers.map((site) => <Checkbox key={site.siteId} checked={prefs.suppliers.includes(site.siteId)} onChange={(on) => setPrefs({ ...prefs, suppliers: on ? [...prefs.suppliers, site.siteId] : prefs.suppliers.filter((id) => id !== site.siteId) })}>{site.name}</Checkbox>)}</div></fieldset>
      <Checkbox checked={prefs.inStock} onChange={(inStock) => setPrefs({ ...prefs, inStock })}>Afișează inițial doar ofertele în stoc</Checkbox>
      <label>Livrare în maximum zile (opțional)<input type="number" min={0} max={365} value={prefs.maxDays ?? ""} onChange={(e) => setPrefs({ ...prefs, maxDays: e.target.value === "" ? null : Number(e.target.value) })} /></label>
      <p className="note">Filtrarea după livrare exclude ofertele al căror termen nu poate fi citit explicit. Poți reseta filtrele la fiecare piesă.</p>
      <div className="actions"><button type="submit">Salvează preferințele</button><button type="button" className="secondary" onClick={() => { try { localStorage.removeItem(PREFERENCES_KEY); setPrefs({ ...defaultPreferences }); setBrands(""); setMessage("Preferințe resetate."); } catch { setMessage("Nu am putut reseta preferințele."); } }}>Resetează preferințele</button></div>
      {message && <p role="status">{message}</p>}
    </form>
  </section>;
}
