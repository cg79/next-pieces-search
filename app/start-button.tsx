"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
const REASONS: Record<string, string> = {
  ACTIVE_SEARCH:
    "Există deja o căutare în desfășurare pentru acest service în FullSD.",
  CONFLICT: "Căutarea nu mai poate fi repornită (anulată sau expirată).",
  NOT_AUTHORIZED: "Acces expirat. Pornește o căutare nouă din FullSD.",
};
export default function StartButton({
  runGuid,
  code,
  ready,
  sites,
  label = "Caută",
}: {
  runGuid: string;
  code: string;
  ready: boolean;
  sites: {
    id: string;
    name: string;
    inRun: boolean;
    ready: boolean;
    hint?: string;
  }[];
  label?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(
    sites.filter((site) => site.ready).map((site) => site.id),
  );
  return (
    <>
      <div className="start-row">
        <button
          type="button"
          disabled={busy || !ready || selected.length === 0}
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
                body: JSON.stringify({ runGuid, sites: selected }),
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
        <div className="site-list" role="group" aria-label="Furnizori">
          {sites.map((site) => (
            <label key={site.id}>
              <input
                type="checkbox"
                disabled={!site.inRun}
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
              {site.hint && <small> ({site.hint})</small>}
            </label>
          ))}
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
