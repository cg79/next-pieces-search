"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import AgentToggle from "./agent-toggle";
import Checkbox from "./checkbox";
interface Site {
  id: string;
  name: string;
  ready: boolean;
  aiOnly?: boolean;
}
export default function LocalSearchForm({
  code,
  sites,
  ready,
  agentReady,
}: {
  code: string;
  sites: Site[];
  ready: boolean;
  agentReady: boolean;
}) {
  const router = useRouter();
  const [piece, setPiece] = useState({
    pieceName: "",
    code: "",
    brand: "",
    vin: "",
  });
  const [selected, setSelected] = useState(
    sites.filter((site) => site.ready && (!site.aiOnly || false)).map((site) => site.id),
  );
  const [useAiAgent, setUseAiAgent] = useState(false);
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
        body: JSON.stringify({ ...piece, sites: selected, useAiAgent }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string };
        if (body.error === "AI_REQUIRED") {
          setError("Bifează „Folosește AI agent” pentru furnizorii adăugați.");
          return;
        }
        throw new Error();
      }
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
        <div className="search-controls">
          <button
            type="submit"
            disabled={
              busy ||
              !ready ||
              (useAiAgent && !agentReady) ||
              !(piece.pieceName.trim() || piece.code.trim()) ||
              selected.length === 0 || sites.some((site) => site.aiOnly && selected.includes(site.id) && !useAiAgent)
            }
            title={ready ? undefined : "Worker-ul local este oprit"}
          >
            Caută
          </button>
          <AgentToggle checked={useAiAgent} available={agentReady} busy={busy} onChange={(enabled) => {
            setUseAiAgent(enabled);
            if (!enabled) setSelected((current) => current.filter((id) => !sites.find((site) => site.id === id)?.aiOnly));
          }} />
        </div>
        <div className="site-list" role="group" aria-label="Furnizori">
          {sites.map((site) => (
            <Checkbox
              key={site.id}
              disabled={site.aiOnly && !useAiAgent}
              checked={selected.includes(site.id)}
              onChange={(on) =>
                setSelected(
                  on
                    ? [...selected, site.id]
                    : selected.filter((id) => id !== site.id),
                )
              }
            >
              {site.name}{site.aiOnly && <small> (AI)</small>}
              {!site.ready && <small> (fără cont)</small>}
            </Checkbox>
          ))}
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
