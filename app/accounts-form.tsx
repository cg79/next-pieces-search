"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Checkbox from "./checkbox";
import AddSupplierButton from "./add-supplier-button";
interface View {
  siteId: string;
  name: string;
  url: string;
  custom: boolean;
  username: string;
  configured: boolean;
  enabled: boolean;
  authRequired: boolean;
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
export default function AccountsForm({
  views,
  code,
}: {
  views: View[];
  code: string;
}) {
  return (
    <>
    <AddSupplierButton code={code} />
    <ul>
      {views.map((view) => (
        <Row
          key={`${view.siteId}:${view.configured}:${view.username}`}
          view={view}
          code={code}
        />
      ))}
    </ul>
    </>
  );
}
