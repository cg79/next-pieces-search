"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
interface Site {
  id: string;
  name: string;
  ready: boolean;
}
export default function LocalSearchForm({
  code,
  sites,
  ready,
}: {
  code: string;
  sites: Site[];
  ready: boolean;
}) {
  const router = useRouter();
  const [piece, setPiece] = useState({
    pieceName: "",
    code: "",
    brand: "",
    vin: "",
  });
  const [selected, setSelected] = useState(
    sites.filter((site) => site.ready).map((site) => site.id),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/local-search", {
        method: "POST",
        credentials: "omit",
        headers: {
          "Content-Type": "application/json",
          "X-Parts-Local-Code": code,
        },
        body: JSON.stringify({ ...piece, sites: selected }),
      });
      if (!response.ok) throw new Error();
      setPiece({ pieceName: "", code: "", brand: "", vin: "" });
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
        {(
          [
            ["pieceName", "Piesă"],
            ["code", "Cod"],
            ["brand", "Marcă"],
            ["vin", "VIN"],
          ] as const
        ).map(([key, label]) => (
          <label key={key}>
            {label}
            <input
              maxLength={200}
              value={piece[key]}
              onChange={(e) => setPiece({ ...piece, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <div className="start-row">
        <button
          type="submit"
          disabled={
            busy ||
            !ready ||
            !(piece.pieceName.trim() || piece.code.trim()) ||
            selected.length === 0
          }
          title={ready ? undefined : "Worker-ul local este oprit"}
        >
          Caută
        </button>
        <div className="site-list" role="group" aria-label="Furnizori">
          {sites.map((site) => (
            <label key={site.id}>
              <input
                type="checkbox"
                checked={selected.includes(site.id)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? [...selected, site.id]
                      : selected.filter((id) => id !== site.id),
                  )
                }
              />{" "}
              {site.name}
              {!site.ready && <small> (fără cont)</small>}
            </label>
          ))}
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
