"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export default function ClearLogButton({
  runGuid,
  code,
  disabled,
}: {
  runGuid: string;
  code: string;
  disabled: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="secondary"
      disabled={busy || disabled}
      title={disabled ? "Căutarea este în curs" : undefined}
      onClick={async () => {
        setBusy(true);
        try {
          await fetch("/api/start", {
            method: "POST",
            credentials: "omit",
            headers: {
              "Content-Type": "application/json",
              "X-Parts-Local-Code": code,
            },
            body: JSON.stringify({ runGuid, action: "clearLog" }),
          });
        } finally {
          setBusy(false);
          router.refresh();
        }
      }}
    >
      Șterge jurnalul
    </button>
  );
}
