"use client";
import { useMemo, useState } from "react";
import type { AgentSettings } from "../lib/agents/registry";
import Select from "./select";

const errors: Record<string, string> = {
  INVALID_AGENT: "Date invalide. Numele are maxim 40 de caractere, comanda este un nume de program sau o cale absolută, fără spații în nume simplu.",
  AGENT_LIMIT: "Ai atins numărul maxim de agenți.",
  NOT_AUTHORIZED: "Conexiunea locală nu este autorizată. Reîncarcă pagina.",
};
const purposes = [
  { id: "implementation", label: "Agent pentru implementare (tabul Cerințe soft)" },
  { id: "browser", label: "Agent pentru căutarea în browser" },
] as const;

export default function AgentsManager({ code, initial, claudeReady }: { code: string; initial: AgentSettings; claudeReady: boolean }) {
  const [settings, setSettings] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [label, setLabel] = useState("");
  const [command, setCommand] = useState("");
  const [args, setArgs] = useState("");
  const [envNames, setEnvNames] = useState("");
  const headers = useMemo(() => ({ "Content-Type": "application/json", "X-Parts-Local-Code": code }), [code]);
  async function send(body: Record<string, unknown>) {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/agents", { method: "POST", credentials: "omit", headers, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) { setMessage(errors[data.error] ?? "Nu am putut executa acțiunea."); return false; }
      setSettings(data as AgentSettings);
      return true;
    } catch { setMessage("Conexiunea locală este întreruptă."); return false; }
    finally { setBusy(false); }
  }
  const options = [{ id: "claude", label: `Claude${claudeReady ? "" : " (neautentificat)"}` }, ...settings.agents.map((a) => ({ id: a.id, label: a.label }))];
  return <>
    <h3>Agenți disponibili</h3>
    <ul>
      <li><strong>Claude</strong> — integrat, doar cu uneltele aplicației.</li>
      {settings.agents.map((agent) => <li key={agent.id}>
        <strong>{agent.label}</strong> — <code>{[agent.command, ...agent.args].join(" ")}</code>
        {agent.envNames.length > 0 && <> · variabile: {agent.envNames.join(", ")}</>}{" "}
        <button type="button" className="secondary" disabled={busy} onClick={() => void send({ action: "remove", id: agent.id })}>Șterge</button>
      </li>)}
    </ul>
    <h3>Ce agent folosesc</h3>
    {purposes.map((purpose) => <div className="select-field" key={purpose.id}>
      <span>{purpose.label}</span>
      <Select
        ariaLabel={purpose.label}
        value={settings.selected[purpose.id]}
        disabled={busy}
        options={options.map((option) => ({ value: option.id, label: option.label }))}
        onChange={(id) => void send({ action: "select", purpose: purpose.id, id })}
      />
    </div>)}
    <h3>Adaugă un agent (Grok, Codex, Kiro…)</h3>
    <form onSubmit={async (e) => {
      e.preventDefault();
      const list = args.split("\n").map((line) => line.trim()).filter(Boolean);
      const names = envNames.split(",").map((name) => name.trim()).filter(Boolean);
      if (await send({ action: "add", label, command, args: list, envNames: names })) { setLabel(""); setCommand(""); setArgs(""); setEnvNames(""); }
    }}>
      <p><label>Nume<input value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} placeholder="Codex" required /></label></p>
      <p><label>Comandă (program instalat local)<input value={command} onChange={(e) => setCommand(e.target.value)} placeholder="codex" required /></label></p>
      <p><label>Argumente, câte unul pe linie. Scrie <code>{"{prompt}"}</code> unde se pune cererea; fără el, cererea ajunge pe stdin.
        <textarea rows={3} value={args} onChange={(e) => setArgs(e.target.value)} placeholder={"exec\n{prompt}"} /></label></p>
      <p><label>Variabile de mediu transmise (separate prin virgulă, opțional)<input value={envNames} onChange={(e) => setEnvNames(e.target.value)} placeholder="gol pentru Codex cu cont ChatGPT" /></label></p>
      <p className="note">
        Codex cu cont ChatGPT: rulează o dată <code>codex login</code> în terminal și lasă câmpul de mai sus gol.
        Tokenul rămâne în folderul programului (<code>~/.codex</code>), pe care Codex îl găsește prin <code>HOME</code>, deja transmis;
        aplicația nu îl citește și nu îl salvează. Dacă folosești <code>CODEX_HOME</code>, scrie-l în câmpul de variabile.
        Pune <code>OPENAI_API_KEY</code> doar dacă vrei să folosești o cheie API.
      </p>
      <button type="submit" disabled={busy || !label.trim() || !command.trim()}>Adaugă agentul</button>
    </form>
    {message && <p role="status">{message}</p>}
    <p className="note" role="note">
      Atenție: agenții externi rulează ca programe locale, fără shell, dar cu propriile unelte (fișiere, comenzi).
      Nu au limitele agentului Claude: doar uneltele aplicației, copiile de siguranță și fișierele protejate.
      Pentru căutarea în browser, aplicația execută ea însăși acțiunile și le verifică (doar site-ul furnizorului,
      fără comenzi), dar programul extern poate folosi totuși propriile unelte. Verifică comanda și argumentele; ele nu sunt testate de aplicație.
      Programele primesc doar o parte din variabilele de mediu: PATH, HOME și cele listate de tine.
    </p>
  </>;
}
