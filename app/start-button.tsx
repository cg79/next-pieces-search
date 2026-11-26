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
  label = "Caută",
}: {
  runGuid: string;
  code: string;
  ready: boolean;
  label?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button
        type="button"
        disabled={busy || !ready}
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
              body: JSON.stringify({ runGuid }),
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
      {error && <p role="alert">{error}</p>}
    </>
  );
}
