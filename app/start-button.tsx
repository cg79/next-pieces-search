"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Checkbox from "./checkbox";
import AgentToggle from "./agent-toggle";
const REASONS: Record<string, string> = {
  AI_REQUIRED: "Bifează „Folosește AI agent” pentru furnizorii adăugați.",
  ACTIVE_SEARCH:
    "Există deja o căutare în desfășurare pentru acest service în FullSD.",
  CONFLICT: "Căutarea nu mai poate fi repornită (anulată sau expirată).",
  NOT_AUTHORIZED: "Acces expirat. Pornește o căutare nouă din FullSD.",
};
export default function StartButton({
  runGuid,
  code,
  ready,
  agentReady,
  sites,
  label = "Caută",
  initialUseAiAgent = false,
}: {
  runGuid: string;
  code: string;
  ready: boolean;
  agentReady: boolean;
  sites: {
    id: string;
    name: string;
    inRun: boolean;
    ready: boolean;
    hint?: string;
    aiOnly?: boolean;
  }[];
  label?: string;
  initialUseAiAgent?: boolean;
}) {
  const router = useRouter();
  const [useAiAgent, setUseAiAgent] = useState(initialUseAiAgent);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(
    sites.filter((site) => site.ready && (!site.aiOnly || initialUseAiAgent)).map((site) => site.id),
  );
  return (
    <>
      <div className="start-row">
        <div className="search-controls">
          <button
            type="button"
            disabled={busy || !ready || selected.length === 0 || sites.some((site) => site.aiOnly && selected.includes(site.id) && !useAiAgent) || (useAiAgent && !agentReady)}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                const response = await fetch("/api/start", {
                  method: "POST",
                  credentials: "omit",
                  headers: {
                    "Content-Type": "application/json",
                    "X-Parts-Local-Code": code,
                  },
                  body: JSON.stringify({ runGuid, sites: selected, useAiAgent }),
                });
                if (!response.ok) {
                  const { error: reason } = (await response
                    .json()
                    .catch(() => ({}))) as { error?: string };
                  setError(
                    REASONS[reason ?? ""] ??
                      "Nu am putut porni căutarea. Verifică FullSD și încearcă din nou.",
                  );
                }
              } finally {
                setBusy(false);
                router.refresh();
              }
            }}
          >
            {label}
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
              disabled={!site.inRun || (site.aiOnly && !useAiAgent)}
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
              {site.hint && <small> ({site.hint})</small>}
            </Checkbox>
          ))}
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
