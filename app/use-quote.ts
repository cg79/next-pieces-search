"use client";
import { useCallback, useEffect, useState } from "react";
import { parseSelection, type Selection } from "../lib/workshop";
export function useQuote(runGuid: string) {
  const key = `parts-quote-v1:${runGuid}`;
  const [selection, setSelection] = useState<Selection>({});
  const [error, setError] = useState("");
  useEffect(() => {
    const read = () => { try { setSelection(parseSelection(JSON.parse(localStorage.getItem(key) ?? "{}"))); } catch { setSelection({}); } };
    read();
    window.addEventListener("parts-quote-changed", read);
    window.addEventListener("storage", read);
    return () => { window.removeEventListener("parts-quote-changed", read); window.removeEventListener("storage", read); };
  }, [key]);
  const update = useCallback((id: string, qty: number) => {
    try {
      const current = parseSelection(JSON.parse(localStorage.getItem(key) ?? "{}"));
      if (qty === 0) delete current[id];
      else current[id] = qty;
      const next = parseSelection(current);
      localStorage.setItem(key, JSON.stringify(next));
      setSelection(next);
      setError("");
      window.dispatchEvent(new Event("parts-quote-changed"));
    } catch { setError("Browserul nu permite salvarea selecției locale."); }
  }, [key]);
  const clear = () => { try { localStorage.removeItem(key); setSelection({}); window.dispatchEvent(new Event("parts-quote-changed")); } catch { setError("Nu am putut șterge selecția locală."); } };
  return { selection, update, clear, error };
}
