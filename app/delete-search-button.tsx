"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
export default function DeleteSearchButton({
  runGuid,
  code,
  disabled,
}: {
  runGuid: string;
  code: string;
  disabled: boolean;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function remove() {
    setBusy(true);
    setError(false);
    try {
      const response = await fetch("/api/start", {
        method: "POST",
        credentials: "omit",
        headers: {
          "Content-Type": "application/json",
          "X-Parts-Local-Code": code,
        },
        body: JSON.stringify({ runGuid, action: "delete" }),
      });
      if (!response.ok) throw new Error();
      dialog.current?.close();
      router.refresh();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="danger icon-button"
        disabled={disabled}
        title={disabled ? "Căutarea este în curs" : "Șterge căutarea"}
        onClick={() => dialog.current?.showModal()}
      >
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6" />
        </svg>
        Șterge căutarea
      </button>
      <dialog ref={dialog} className="confirm" onClose={() => setError(false)}>
        <h3>Ștergi această căutare?</h3>
        <p>
          Se șterg jurnalul și rezultatele de la furnizori de pe acest
          calculator. În FullSD nu se șterge nimic.
        </p>
        {error && <p role="alert">Nu am putut șterge. Încearcă din nou.</p>}
        <div className="actions">
          <button
            type="button"
            className="secondary"
            onClick={() => dialog.current?.close()}
          >
            Anulează
          </button>
          <button
            type="button"
            className="danger solid"
            disabled={busy}
            onClick={() => void remove()}
          >
            Șterge
          </button>
        </div>
      </dialog>
    </>
  );
}
