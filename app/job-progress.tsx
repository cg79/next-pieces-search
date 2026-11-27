"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { LocalJob } from "../lib/store";
import Collapse from "./collapse";
type Progress = NonNullable<LocalJob["taskProgress"]>;
const labels = { pending: "În așteptare", running: "În curs", awaiting_auth: "Necesită autentificare", done: "Verificat", failed: "Eroare", cancelled: "Oprit" };
export default function JobProgress({ runGuid, code, progress, tasks, idle }: { runGuid: string; code: string; progress: Progress; tasks: { key: string; label: string; pieceGuid: string; siteId: string }[]; idle: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const values = Object.values(progress);
  const completed = values.filter((p) => ["done", "failed", "cancelled"].includes(p.status)).length;
  const failed = values.filter((p) => p.status === "failed").length;
  async function action(name: string, task?: { pieceGuid: string; siteId: string }) {
    setBusy(task ? `${task.pieceGuid}:${task.siteId}` : "all"); setMessage("");
    try {
      const response = await fetch("/api/start", { method: "POST", credentials: "omit", headers: { "Content-Type": "application/json", "X-Parts-Local-Code": code }, body: JSON.stringify({ action: name, runGuid, ...task }) });
      if (!response.ok) throw new Error();
      setMessage(name.startsWith("cancel") ? "Oprirea a fost solicitată." : "Verificările selectate au fost puse în coadă.");
      router.refresh();
    } catch { setMessage("Nu am putut executa acțiunea. Verifică starea și încearcă din nou."); } finally { setBusy(""); }
  }
  if (!values.length) return null;
  const SHOW_DETAILS = false; // hidden for now: status line and per-check list
  return <section className="job-progress" aria-label="Progres căutare">
    {SHOW_DETAILS && <p role="status">{completed} din {values.length} verificări încheiate{failed ? ` · ${failed} cu eroare` : ""}{idle && completed === values.length ? " · Căutare încheiată" : ""}.</p>}
    <progress value={completed} max={values.length} aria-label="Verificări încheiate" />
    <div className="actions">{!idle && <button type="button" className="secondary" disabled={!!busy} onClick={() => void action("cancelRun")}>Oprește căutarea</button>}{idle && values.some((p) => ["failed", "cancelled"].includes(p.status)) && <button type="button" disabled={!!busy} onClick={() => void action("retryFailed")}>Reîncearcă verificările nereușite</button>}</div>
    {SHOW_DETAILS && <Collapse title="Starea fiecărei verificări"><ul>{tasks.map((task) => {
      const item = progress[task.key];
      if (!item) return null;
      const terminal = ["done", "failed", "cancelled"].includes(item.status);
      return <li key={task.key}><div className="row"><span>{task.label} · {labels[item.status]}{item.error && ` (${item.error})`}</span>{!terminal && !idle && <button type="button" className="secondary" disabled={!!busy} onClick={() => void action("cancelTask", task)}>Oprește verificarea</button>}{idle && terminal && <button type="button" className="secondary" disabled={!!busy} onClick={() => void action("retryTask", task)}>{item.status === "done" ? "Actualizează oferta" : "Reîncearcă"}</button>}</div></li>;
    })}</ul></Collapse>}
    {message && <p role="status">{message}</p>}
  </section>;
}
