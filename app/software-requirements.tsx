"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Collapse from "./collapse";
import type { SoftwareRun } from "../lib/software/store";
import { mergeSoftwareSnapshot, pendingQuestion, type SoftwareSnapshot as Snapshot } from "../lib/software/view";
const errors: Record<string, string> = {
  IMPLEMENTATION_BUSY: "Agentul lucrează încă. Așteaptă sau oprește-l.",
  EMPTY_REQUIREMENTS: "Scrie un mesaj înainte de a-l trimite.",
  SOFTWARE_WORKER_UNAVAILABLE: "Workerul de implementare este oprit. Repornește aplicația sau rulează npm run software-worker.",
  CLAUDE_NOT_AUTHENTICATED: "Autentifică-te în Claude Code din tabul Agent Claude.",
  NOT_AUTHORIZED: "Conexiunea locală nu este autorizată. Reîncarcă pagina.",
  RUN_NOT_ACTIVE: "Rularea s-a încheiat deja.",
  QUESTION_NOT_OPEN: "Întrebarea a primit deja răspuns sau nu mai este activă.",
};
const isOpen = (run: SoftwareRun) => run.status === "queued" || run.status === "running";
const who: Record<string, string> = { assistant: "Claude", question: "Claude întreabă", user: "Tu", tool: "Implementare", system: "Stare" };
export default function SoftwareRequirements({ code, claudeReady }: { code: string; claudeReady: boolean }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [loggedIn, setLoggedIn] = useState(claudeReady);
  const [message, setMessage] = useState("");
  const [connected, setConnected] = useState(false);
  const [text, setText] = useState("");
  const chatBox = useRef<HTMLDivElement>(null);
  const headers = useMemo(() => ({ "Content-Type": "application/json", "X-Parts-Local-Code": code }), [code]);
  const runs = useMemo(() => [...(snapshot?.runs ?? [])].reverse(), [snapshot]); // oldest first
  const active = runs.find(isOpen);
  const question = active && pendingQuestion(active);
  const total = runs.reduce((n, run) => n + run.messages.length + 1, 0);
  useEffect(() => {
    const box = chatBox.current;
    if (box && box.scrollHeight - box.scrollTop - box.clientHeight < 160) requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; });
  }, [total]);
  useEffect(() => {
    const controller = new AbortController();
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    let delay = 1000;
    const connect = async () => {
      let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
      try {
        const response = await fetch("/api/software/events", { method: "POST", credentials: "omit", headers, signal: controller.signal });
        if (!response.ok || !response.body) throw new Error("STREAM_UNAVAILABLE");
        reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        setConnected(true); delay = 1000;
        while (!controller.signal.aborted) {
          const next = await reader.read();
          if (next.done) break;
          buffer += decoder.decode(next.value, { stream: true });
          if (buffer.length > 2_000_000) throw new Error("STREAM_TOO_LARGE");
          let end: number;
          while ((end = buffer.indexOf("\n\n")) >= 0) {
            const frame = buffer.slice(0, end); buffer = buffer.slice(end + 2);
            const data = frame.split("\n").filter((line) => line.startsWith("data: ")).map((line) => line.slice(6)).join("\n");
            if (data) { const next = JSON.parse(data) as Snapshot; setSnapshot((previous) => mergeSoftwareSnapshot(previous, next)); }
          }
        }
      } catch { /* Keep the conversation while reconnecting. */ }
      finally { try { await reader?.cancel(); } catch {} }
      if (!controller.signal.aborted) { setConnected(false); reconnect = setTimeout(() => { void connect(); }, delay); delay = Math.min(delay * 2, 15000); }
    };
    void connect();
    return () => { controller.abort(); clearTimeout(reconnect); };
  }, [headers]);
  async function request(action: "send" | "answer" | "cancel" | "clear" | "checkLogin", reply?: string) {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/software", { method: "POST", credentials: "omit", headers,
        body: JSON.stringify({ action, id: active?.id, questionId: question?.id, text: reply }),
      });
      const data = await response.json();
      if (!response.ok) { setMessage(errors[data.error] ?? "Nu am putut executa acțiunea. Încearcă din nou."); return; }
      if (action === "checkLogin") { setLoggedIn(data.loggedIn === true); setMessage(data.loggedIn ? "Claude Code este autentificat." : errors.CLAUDE_NOT_AUTHENTICATED); return; }
      if (action === "send" || action === "answer") setText("");
      setSnapshot((previous) => mergeSoftwareSnapshot(previous, data as Snapshot));
      if (action === "cancel") setMessage("Oprirea a fost solicitată. Modificările aplicate rămân în proiect.");
      requestAnimationFrame(() => { if (chatBox.current) chatBox.current.scrollTop = chatBox.current.scrollHeight; });
    } catch { setMessage("Conexiunea locală este întreruptă. Mesajul tău a fost păstrat."); }
    finally { setBusy(false); }
  }
  const ready = !!snapshot?.workerAlive && loggedIn;
  const canSend = !busy && !!text.trim() && (question ? true : !active && ready);
  const submit = () => { if (canSend) void request(question ? "answer" : "send", text); };
  return <section className="card software-requirements">
    <div className="row"><h2>Cerințe soft</h2><span className={snapshot?.workerAlive ? "badge ready" : "badge"}>{snapshot?.workerAlive ? "Agent de implementare disponibil" : "Worker de implementare oprit"}</span></div>
    <p className="note">Claude aplică modificările în codul acestei aplicații (devin vizibile după recompilare și repornire în producție) și folosește abonamentul contului Claude Code. {connected ? "" : "Reconectare la mesaje…"}</p>
    <div ref={chatBox} className="implementation-messages chat" role="log" aria-live="polite" aria-label="Conversația cu agentul">
      {!runs.length && <p className="note">Descrie schimbarea dorită și rezultatul așteptat. Conversația cu agentul apare aici.</p>}
      {runs.map((run) => <div key={run.id} className="chat-run">
        <div className="chat-msg user"><b>{who.user}</b><p>{run.prompt}</p></div>
        {run.messages.map((m) => <div key={m.id} className={`chat-msg ${m.role}`}><b>{who[m.role]} · {new Date(m.at).toLocaleTimeString("ro-RO")}</b><p>{m.text}</p></div>)}
        {!!run.modifiedFiles.length && <Collapse title={`Fișiere modificate (${run.modifiedFiles.length})`}><ul className="implementation-files">{run.modifiedFiles.map((name) => <li key={name}>{name}</li>)}</ul></Collapse>}
      </div>)}
      {active && !question && <p className="note chat-working">Claude lucrează…</p>}
    </div>
    {!!question?.options?.length && <div className="actions chat-options">{question.options.map((o) => <button key={o} type="button" className="secondary" disabled={busy} onClick={() => void request("answer", o)}>{o}</button>)}</div>}
    <form className="chat-composer" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={8000} rows={2} disabled={!snapshot}
        aria-label="Mesaj către agent" placeholder={question ? "Răspunde la întrebarea agentului…" : "Scrie un mesaj pentru agent…"}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
      <div className="actions">
        <button type="submit" disabled={!canSend}>Trimite</button>
        {active && <button type="button" className="secondary" disabled={busy} onClick={() => void request("cancel")}>Oprește</button>}
        <button type="button" className="secondary" disabled={busy || !!active || !runs.length}
          onClick={() => { if (confirm("Ștergi conversația și contextul lui Claude? Modificările din cod rămân.")) void request("clear"); }}>Șterge conversația</button>
        {!loggedIn && <button type="button" className="secondary" disabled={busy} onClick={() => void request("checkLogin")}>Verifică autentificarea Claude</button>}
      </div>
    </form>
    {!loggedIn && <p className="note">Autentifică-te din tabul „Agent Claude”, apoi verifică autentificarea aici.</p>}
    {!snapshot?.workerAlive && <p className="note">Workerul pornește împreună cu aplicația. După actualizare, repornește aplicația sau rulează <code>npm run software-worker</code>.</p>}
    {message && <p role="status">{message}</p>}
  </section>;
}
