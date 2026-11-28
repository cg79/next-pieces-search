"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Checkbox from "./checkbox";
import AddSupplierButton from "./add-supplier-button";
import Tabs, { Tab } from "./tabs";
import { DISMANTLERS } from "../lib/dismantlers";
interface View {
  siteId: string;
  name: string;
  url: string;
  custom: boolean;
  username: string;
  configured: boolean;
  enabled: boolean;
  authRequired: boolean;
  category?: "dismantler";
}
function Row({ view, code }: { view: View; code: string }) {
  const router = useRouter();
  const [username, setUsername] = useState(view.username);
  const [password, setPassword] = useState("");
  const [enabled, setEnabled] = useState(view.configured ? view.enabled : true);
  const [message, setMessage] = useState("");
  async function send(body: Record<string, unknown>) {
    setMessage("");
    try {
      const response = await fetch("/api/accounts", {
        method: "POST",
        credentials: "omit",
        headers: {
          "Content-Type": "application/json",
          "X-Parts-Local-Code": code,
        },
        body: JSON.stringify({ siteId: view.siteId, ...body }),
      });
      if (!response.ok) throw new Error();
      setPassword("");
      setMessage("Salvat.");
      router.refresh();
    } catch {
      setMessage(view.custom ? "Nu s-a putut salva. Încearcă din nou." : "Nu s-a putut salva. Completează utilizatorul și parola.");
    }
  }
  return (
    <li>
      <div className="row">
        <div><strong>{view.name}</strong>{view.custom && <p className="note supplier-address">{view.url} · Agent AI</p>}</div>
        <span>
          {!view.configured
            ? "Neconfigurat"
            : view.authRequired
              ? "Autentificare eșuată — salvează din nou"
              : view.enabled
                ? "Configurat"
                : "Dezactivat"}
        </span>
      </div>
      <div className="account-form">
        <input
          aria-label={`Utilizator ${view.name}`}
          name={`${view.siteId}-user`}
          autoComplete="off"
          data-lpignore="true"
          data-1p-ignore="true"
          placeholder={view.custom ? "Utilizator (opțional)" : "Utilizator"}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <input
          aria-label={`Parolă ${view.name}`}
          type="text"
          className="secret"
          spellCheck={false}
          autoCapitalize="off"
          name={`${view.siteId}-secret`}
          autoComplete="off"
          data-lpignore="true"
          data-1p-ignore="true"
          placeholder={
            view.configured ? "Lasă gol pentru a păstra parola" : "Parolă"
          }
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Checkbox checked={enabled} onChange={setEnabled}>
          Activ
        </Checkbox>
        <div className="actions">
          <button
            type="button"
            onClick={() =>
              void send({ action: "save", username, password, enabled })
            }
          >
            Salvează
          </button>
          {view.configured && (
            <button
              type="button"
              className="secondary"
              onClick={() => void send({ action: "delete" })}
            >
              Șterge
            </button>
          )}
        </div>
      </div>
      {message && <p role="status">{message}</p>}
    </li>
  );
}
// One-click add of a known dismantler site (searched with the AI agent, like any custom supplier).
function Suggestions({ views, code }: { views: View[]; code: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const have = new Set(views.map((v) => v.url.replace(/^https:\/\/(www\.)?/, "").replace(/\/.*$/, "")));
  const missing = DISMANTLERS.filter((d) => !have.has(d.url.replace(/^https:\/\/(www\.)?/, "").replace(/\/.*$/, "")));
  if (!missing.length) return null;
  const add = async (url: string) => {
    setBusy(url);
    await fetch("/api/accounts", {
      method: "POST", credentials: "omit",
      headers: { "Content-Type": "application/json", "X-Parts-Local-Code": code },
      body: JSON.stringify({ action: "add", category: "dismantler", url }),
    }).catch(() => undefined);
    setBusy("");
    router.refresh();
  };
  return (
    <>
      <h3>Site-uri sugerate</h3>
      <ul>
        {missing.map((d) => (
          <li key={d.url}>
            <div className="row">
              <div><strong>{d.name}</strong><p className="note supplier-address">{d.url} · {d.note}</p></div>
              <button type="button" className="secondary small" disabled={busy !== ""} onClick={() => void add(d.url)}>Adaugă</button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
export default function AccountsForm({
  views,
  code,
}: {
  views: View[];
  code: string;
}) {
  const [tab, setTab] = useState(0);
  const list = (items: View[]) => (
    <ul>
      {items.map((view) => (
        <Row key={`${view.siteId}:${view.configured}:${view.username}`} view={view} code={code} />
      ))}
    </ul>
  );
  const dismantlers = views.filter((v) => v.category === "dismantler");
  return (
    <Tabs idPrefix="accounts" tabIndex={tab} tabIndexChanged={setTab}>
      <Tab title="Magazine auto">
        <AddSupplierButton code={code} />
        {list(views.filter((v) => v.category !== "dismantler"))}
      </Tab>
      <Tab title="Dezmembrări">
        <AddSupplierButton code={code} category="dismantler" />
        {list(dismantlers)}
        <Suggestions views={views} code={code} />
      </Tab>
    </Tabs>
  );
}
