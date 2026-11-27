"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import type { RichNode } from "../lib/software/document";
import type { SoftwareRun } from "../lib/software/store";
import { mergeSoftwareSnapshot, type SoftwareSnapshot as Snapshot } from "../lib/software/view";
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
};
const labels: Record<SoftwareRun["status"], string> = { queued: "În coadă", running: "În implementare", succeeded: "Finalizat", failed: "Încheiat cu eroare", cancelled: "Oprit" };
const textBlocks = (text: string): RichNode[] => text.split(/\r?\n/).map((line) => ({ type: "paragraph", ...(line ? { content: [{ type: "text", text: line }] } : {}) }));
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
  const transcriptExtensions = useMemo(() => [StarterKit.configure({ link: false })], []);
  const editor = useEditor({ extensions, immediatelyRender: false, content: empty, editable: false,
    editorProps: { attributes: { "aria-label": "Cerințe de implementat", class: "requirements-document" } },
    onUpdate: () => { edits.current++; dirtyRef.current = true; setDirty(true); setRevision((n) => n + 1); },
  });
  const transcript = useEditor({ extensions: transcriptExtensions, immediatelyRender: false, content: empty, editable: false,
    editorProps: { attributes: { "aria-label": "Mesajele agentului de implementare", class: "implementation-transcript" } },
  });
  const active = snapshot?.runs.find((run) => run.status === "queued" || run.status === "running");
  const selected = snapshot?.runs.find((run) => run.id === selectedId) ?? snapshot?.runs[0];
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
    if (!transcript) return;
    const nearBottom = !transcriptBox.current || transcriptBox.current.scrollHeight - transcriptBox.current.scrollTop - transcriptBox.current.clientHeight < 80;
    const content: RichNode[] = selected ? [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Cerințele acestei rulări" }] },
      ...textBlocks(selected.prompt),
      ...selected.messages.flatMap((entry): RichNode[] => [
        { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: `${entry.role === "assistant" ? "Claude" : entry.role === "tool" ? "Implementare" : "Stare"} · ${new Date(entry.at).toLocaleTimeString("ro-RO")}` }] },
        ...textBlocks(entry.text),
      ]),
    ] : textBlocks("Mesajele și pașii agentului vor apărea aici după pornirea unei implementări.");
    transcript.commands.setContent({ type: "doc", content }, { emitUpdate: false });
    if (nearBottom) requestAnimationFrame(() => { if (transcriptBox.current) transcriptBox.current.scrollTop = transcriptBox.current.scrollHeight; });
  }, [transcript, selected]);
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
  async function request(action: "save" | "start" | "cancel" | "load" | "checkLogin") {
    setBusy(true); setMessage("");
    try {
      const editSequence = edits.current;
      const document = editor?.getJSON();
      const response = await fetch("/api/software", { method: "POST", credentials: "omit", headers,
        body: JSON.stringify({ action, document, version: version.current, id: active?.id }),
      });
      const data = await response.json();
      if (!response.ok) { setMessage(errors[data.error] ?? "Nu am putut executa acțiunea. Încearcă din nou."); return; }
      if (action === "checkLogin") { setLoggedIn(data.loggedIn === true); setMessage(data.loggedIn ? "Claude Code este autentificat." : errors.CLAUDE_NOT_AUTHENTICATED); return; }
      if (action === "save" || action === "start" || action === "load") {
        if (action === "load" || edits.current === editSequence) { dirtyRef.current = false; setDirty(false); }
        version.current = data.draft.version;
        if (action === "load") editor?.commands.setContent(data.draft.document, { emitUpdate: false });
      }
      setSnapshot((previous) => mergeSoftwareSnapshot(previous, data as Snapshot));
      if (action === "start") setSelectedId(data.runs[0]?.id ?? "");
      setMessage(action === "save" ? "Cerințe salvate." : action === "cancel" ? "Oprirea a fost solicitată. Modificările aplicate rămân în proiect." : action === "load" ? "Varianta salvată a fost încărcată." : "Implementarea a fost pusă în coadă.");
    } catch { setMessage("Conexiunea locală este întreruptă. Textul din editor a fost păstrat."); }
    finally { setBusy(false); }
  }
  return <section className="card software-requirements">
    <div className="row"><h2>Cerințe soft</h2><span className={snapshot?.workerAlive ? "badge ready" : "badge"}>{snapshot?.workerAlive ? "Agent de implementare disponibil" : "Worker de implementare oprit"}</span></div>
    <p>Descrie schimbarea dorită și rezultatul așteptat. Claude aplică modificările în codul acestei aplicații și afișează aici progresul și verificările.</p>
    <p className="note">Modificările sunt salvate în sursele acestei instalări. Pentru o aplicație pornită în producție, devin vizibile după recompilare și repornire.</p>
    <div className="requirements-toolbar" role="toolbar" aria-label="Formatarea cerințelor">
      <button type="button" className="secondary" disabled={!editor || !snapshot} onClick={() => editor?.chain().focus().toggleBold().run()}>Aldin</button>
      <button type="button" className="secondary" disabled={!editor || !snapshot} onClick={() => editor?.chain().focus().toggleItalic().run()}>Cursiv</button>
      <button type="button" className="secondary" disabled={!editor || !snapshot} onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}>Titlu</button>
      <button type="button" className="secondary" disabled={!editor || !snapshot} onClick={() => editor?.chain().focus().toggleBulletList().run()}>Listă</button>
      <button type="button" className="secondary" disabled={!editor || !snapshot} onClick={() => editor?.chain().focus().toggleOrderedList().run()}>Pași</button>
    </div>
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
    <div className="row implementation-history"><h3>Mesajele agentului</h3>{!!snapshot?.runs.length && <label>Rulare<select value={selected?.id ?? ""} onChange={(e) => setSelectedId(e.target.value)}>{snapshot.runs.map((run) => <option key={run.id} value={run.id}>{new Date(run.createdAt).toLocaleString("ro-RO")} · {labels[run.status]}</option>)}</select></label>}</div>
    <p className="note" role="status">{connected ? "Mesajele sunt actualizate în timp real." : "Reconectare la mesajele agentului…"}{selected && ` ${labels[selected.status]}.`}</p>
    <div ref={transcriptBox} className="implementation-messages" role="log" aria-live="polite" aria-label="Conversația cu agentul"><EditorContent editor={transcript} /></div>
    {!!selected?.modifiedFiles.length && <details className="implementation-files"><summary>Fișiere modificate ({selected.modifiedFiles.length})</summary><ul>{selected.modifiedFiles.map((name) => <li key={name}>{name}</li>)}</ul></details>}
  </section>;
}
