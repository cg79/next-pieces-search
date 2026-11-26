"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export default function AuthenticationActions({
  runGuid,
  requestId,
  code,
  ready,
}: {
  runGuid: string;
  requestId: string;
  code: string;
  ready: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(action: "confirm" | "cancel") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/authentication", {
        method: "POST",
        credentials: "omit",
        signal: AbortSignal.timeout(10_000),
        headers: {
          "Content-Type": "application/json",
          "X-Parts-Local-Code": code,
        },
        body: JSON.stringify({ runGuid, requestId, action }),
      });
      if (!response.ok) throw new Error("STALE_AUTHENTICATION");
    } catch {
      setError(
        "Nu am putut confirma solicitarea. Verifică dacă workerul este pornit și actualizează pagina.",
      );
    } finally {
      setBusy(false);
      router.refresh();
    }
  }
  return (
    <div className="auth-actions">
      <button
        type="button"
        disabled={busy || !ready}
        onClick={() => void submit("confirm")}
      >
        Am terminat autentificarea
      </button>
      <button
        type="button"
        className="secondary"
        disabled={busy || !ready}
        onClick={() => void submit("cancel")}
      >
        Anulează autentificarea
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
