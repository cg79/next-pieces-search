"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import type { RichNode } from "../lib/software/document";
import type { SoftwareRun } from "../lib/software/store";
import { mergeSoftwareSnapshot, pendingQuestion, type SoftwareSnapshot as Snapshot } from "../lib/software/view";
const empty: RichNode = { type: "doc", content: [{ type: "paragraph" }] };
const errors: Record<string, string> = {
  DRAFT_CONFLICT: "Cerințele au fost schimbate în alt tab. Reîncarcă varianta salvată înainte să continui.",
  IMPLEMENTATION_BUSY: "Există deja o implementare în curs.",
  EMPTY_REQUIREMENTS: "Scrie cerințele înainte de a porni agentul.",
  SOFTWARE_WORKER_UNAVAILABLE: "Workerul de implementare este oprit. Repornește aplicația sau rulează npm run software-worker.",
  CLAUDE_NOT_AUTHENTICATED: "Autentifică-te în Claude Code din tabul Agent Claude.",
  DOCUMENT_TOO_LARGE: "Documentul este prea mare. Limita este de 20.000 de caractere de text.",
  INVALID_DOCUMENT: "Documentul conține o structură neacceptată. Folosește text, titluri și liste.",
  NOT_AUTHORIZED: "Conexiunea locală nu este autorizată. Reîncarcă pagina.",
  RUN_NOT_ACTIVE: "Rularea s-a încheiat deja.",
  QUESTION_NOT_OPEN: "Întrebarea a primit deja răspuns sau nu mai este activă.",
};
const isOpen = (run: SoftwareRun) => run.status === "queued" || run.status === "running";
const labels: Record<SoftwareRun["status"], string> = { queued: "În coadă", running: "În implementare", succeeded: "Finalizat", failed: "Încheiat cu eroare", cancelled: "Oprit" };
const who: Record<string, string> = { assistant: "Claude", question: "Claude întreabă", user: "Tu", tool: "Implementare", system: "Stare" };
export default function SoftwareRequirements({ code, claudeReady }: { code: string; claudeReady: boolean }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loggedIn, setLoggedIn] = useState(claudeReady);
  const [message, setMessage] = useState("");
  const [connected, setConnected] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [, setRevision] = useState(0);
  const version = useRef(-1);
  const edits = useRef(0);
  const dirtyRef = useRef(false);
  const transcriptBox = useRef<HTMLDivElement>(null);
  const extensions = useMemo(() => [StarterKit.configure({ link: false, heading: { levels: [1, 2, 3] } })], []);
  const editor = useEditor({ extensions, immediatelyRender: false, content: empty, editable: false,
    editorProps: { attributes: { "aria-label": "Cerințe de implementat", class: "requirements-document" } },
    onUpdate: () => { edits.current++; dirtyRef.current = true; setDirty(true); setRevision((n) => n + 1); },
  });
  const [answer, setAnswer] = useState("");
  const active = snapshot?.runs.find((run) => run.status === "queued" || run.status === "running");
  const selected = snapshot?.runs.find((run) => run.id === selectedId) ?? snapshot?.runs[0];
  const question = selected && isOpen(selected) ? pendingQuestion(selected) : undefined;
  const headers = useMemo(() => ({ "Content-Type": "application/json", "X-Parts-Local-Code": code }), [code]);
  useEffect(() => {
    if (!editor || !snapshot) return;
    editor.setEditable(true, false);
    if (!dirtyRef.current && snapshot.draft.version > version.current) {
      editor.commands.setContent(snapshot.draft.document, { emitUpdate: false });
      version.current = snapshot.draft.version;
    }
  }, [editor, snapshot]);
  useEffect(() => {
    const box = transcriptBox.current;
    if (box && box.scrollHeight - box.scrollTop - box.clientHeight < 120) requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; });
  }, [selected?.messages.length]);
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
      } catch { /* Keep the current document and messages while reconnecting. */ }
      finally { try { await reader?.cancel(); } catch {} }
      if (!controller.signal.aborted) { setConnected(false); reconnect = setTimeout(() => { void connect(); }, delay); delay = Math.min(delay * 2, 15000); }
    };
    void connect();
    return () => { controller.abort(); clearTimeout(reconnect); };
  }, [headers]);
  async function request(action: "save" | "start" | "cancel" | "load" | "checkLogin" | "answer", reply?: string) {
    setBusy(true); setMessage("");
    try {
      const editSequence = edits.current;
      const document = editor?.getJSON();
      const response = await fetch("/api/software", { method: "POST", credentials: "omit", headers,
        body: JSON.stringify({ action, document, version: version.current, id: active?.id, questionId: question?.id, text: reply }),
      });
      const data = await response.json();
      if (!response.ok) { setMessage(errors[data.error] ?? "Nu am putut executa acțiunea. Încearcă din nou."); return; }
      if (action === "checkLogin") { setLoggedIn(data.loggedIn === true); setMessage(data.loggedIn ? "Claude Code este autentificat." : errors.CLAUDE_NOT_AUTHENTICATED); return; }
      if (action === "answer") setAnswer("");
      if (action === "save" || action === "start" || action === "load") {
        if (action === "load" || edits.current === editSequence) { dirtyRef.current = false; setDirty(false); }
        version.current = data.draft.version;
        if (action === "load") editor?.commands.setContent(data.draft.document, { emitUpdate: false });
      }
      setSnapshot((previous) => mergeSoftwareSnapshot(previous, data as Snapshot));
      if (action === "start") setSelectedId(data.runs[0]?.id ?? "");
      setMessage(action === "save" ? "Cerințe salvate." : action === "cancel" ? "Oprirea a fost solicitată. Modificările aplicate rămân în proiect." : action === "load" ? "Varianta salvată a fost încărcată." : action === "answer" ? "Răspunsul a fost trimis." : "Implementarea a fost pusă în coadă.");
    } catch { setMessage("Conexiunea locală este întreruptă. Textul din editor a fost păstrat."); }
    finally { setBusy(false); }
  }
  return <section className="card software-requirements">
    <div className="row"><h2>Cerințe soft</h2><span className={snapshot?.workerAlive ? "badge ready" : "badge"}>{snapshot?.workerAlive ? "Agent de implementare disponibil" : "Worker de implementare oprit"}</span></div>
    <p>Descrie schimbarea dorită și rezultatul așteptat. Claude aplică modificările în codul acestei aplicații și afișează aici progresul și verificările.</p>
    <p className="note">Modificările sunt salvate în sursele acestei instalări. Pentru o aplicație pornită în producție, devin vizibile după recompilare și repornire.</p>
    <div className="row implementation-history"><h3>Conversație</h3>{!!snapshot?.runs.length && <label>Rulare<select value={selected?.id ?? ""} onChange={(e) => setSelectedId(e.target.value)}>{snapshot.runs.map((run) => <option key={run.id} value={run.id}>{new Date(run.createdAt).toLocaleString("ro-RO")} · {labels[run.status]}</option>)}</select></label>}</div>
    <p className="note" role="status">{connected ? "Mesajele sunt actualizate în timp real." : "Reconectare la mesajele agentului…"}{selected && ` ${labels[selected.status]}.`}</p>
    <div ref={transcriptBox} className="implementation-messages chat" role="log" aria-live="polite" aria-label="Conversația cu agentul">
      {selected ? <>
        <div className="chat-msg user"><b>{who.user}</b><p>{selected.prompt}</p></div>
        {selected.messages.map((m) => <div key={m.id} className={`chat-msg ${m.role}`}><b>{who[m.role]} · {new Date(m.at).toLocaleTimeString("ro-RO")}</b><p>{m.text}</p></div>)}
      </> : <p className="note">Cerințele tale și mesajele agentului vor apărea aici după pornirea unei implementări.</p>}
    </div>
    {question && <form className="chat-answer" onSubmit={(e) => { e.preventDefault(); if (answer.trim()) void request("answer", answer); }}>
      {!!question.options?.length && <div className="actions">{question.options.map((o) => <button key={o} type="button" className="secondary" disabled={busy} onClick={() => void request("answer", o)}>{o}</button>)}</div>}
      <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={4000} rows={3} aria-label="Răspunsul tău către agent" placeholder="Scrie răspunsul tău…" />
      <button type="submit" disabled={busy || !answer.trim()}>Trimite răspunsul</button>
    </form>}
    {!!selected?.modifiedFiles.length && <details className="implementation-files"><summary>Fișiere modificate ({selected.modifiedFiles.length})</summary><ul>{selected.modifiedFiles.map((name) => <li key={name}>{name}</li>)}</ul></details>}
    <h3>Cerințe noi</h3>
    <EditorContent editor={editor} />
    <p className="note">{dirty ? "Ai modificări nesalvate." : snapshot ? "Cerințele sunt salvate local." : "Se încarcă documentul…"} Implementarea folosește contul Claude Code și consumă din abonamentul acestuia.</p>
    <div className="actions">
      <button type="button" className="secondary" disabled={busy || !snapshot || !dirty} onClick={() => void request("save")}>Salvează cerințele</button>
      <button type="button" disabled={busy || !snapshot?.workerAlive || !loggedIn || !!active || !editor?.getText().trim()} onClick={() => void request("start")}>Implementează cu Claude</button>
      {active && <button type="button" className="secondary" disabled={busy} onClick={() => void request("cancel")}>Oprește implementarea</button>}
      <button type="button" className="secondary" disabled={busy} onClick={() => void request("checkLogin")}>Verifică autentificarea Claude</button>
    </div>
    {!loggedIn && <p className="note">Autentifică-te din tabul „Agent Claude”, apoi verifică autentificarea aici.</p>}
    {!snapshot?.workerAlive && <p className="note">Workerul pornește împreună cu aplicația. După actualizare, repornește aplicația sau rulează <code>npm run software-worker</code>.</p>}
    {message && <p role="status">{message}{message === errors.DRAFT_CONFLICT && <button type="button" className="secondary" disabled={busy} onClick={() => void request("load")}>Reîncarcă varianta salvată</button>}</p>}
  </section>;
}
