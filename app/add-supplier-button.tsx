"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ModalDlg from "./modal-dlg";

export default function AddSupplierButton({ code, category }: { code: string; category?: "dismantler" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ url: "", username: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const site = useRef<HTMLInputElement>(null);
  async function save() {
    if (busy) return false;
    if (!draft.url.trim()) {
      setError("Completează site-ul furnizorului.");
      site.current?.focus();
      return false;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/accounts", {
        method: "POST", credentials: "omit",
        headers: { "Content-Type": "application/json", "X-Parts-Local-Code": code },
        body: JSON.stringify({ action: "add", category, ...draft }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string };
        setError(body.error === "SUPPLIER_EXISTS" ? "Acest furnizor există deja în listă."
          : body.error === "INVALID_SITE" ? "Introdu adresa HTTPS a site-ului, fără date de autentificare sau parametri de sesiune."
          : "Nu am putut salva furnizorul. Încearcă din nou.");
        if (["SUPPLIER_EXISTS", "INVALID_SITE"].includes(body.error ?? "")) site.current?.focus();
        return false;
      }
      setDraft({ url: "", username: "", password: "" });
      router.refresh();
      return true;
    } catch {
      setError("Nu am putut salva furnizorul. Verifică conexiunea și încearcă din nou.");
      return false;
    } finally { setBusy(false); }
  }
  return <>
    <div className="supplier-toolbar">
      <button type="button" onClick={() => { setError(""); setOpen(true); }}>Adaugă furnizor</button>
    </div>
    <ModalDlg title="Adaugă furnizor" isOpen={open} setIsOpen={setOpen}
      onAccept={save} acceptDisabled={busy} acceptButtonText="Adaugă furnizor">
      <form className="supplier-fields" onSubmit={async (event) => {
        event.preventDefault();
        if (await save()) setOpen(false);
      }}>
        <label>Site *
          <input ref={site} name="supplier-site" inputMode="url" autoComplete="url" required maxLength={1000}
            placeholder="https://www.autodoc24.ro/" value={draft.url}
            onChange={(event) => setDraft({ ...draft, url: event.target.value })} />
        </label>
        <label>Utilizator (opțional)
          <input name="new-supplier-user" autoComplete="off" maxLength={250} value={draft.username}
            onChange={(event) => setDraft({ ...draft, username: event.target.value })} />
        </label>
        <label>Parolă (opțional)
          <input type="password" name="new-supplier-secret" autoComplete="new-password" maxLength={1000}
            value={draft.password} onChange={(event) => setDraft({ ...draft, password: event.target.value })} />
        </label>
        <p className="note">Furnizorii adăugați se folosesc în căutări cu agent AI. Poți lăsa utilizatorul și parola necompletate.</p>
        {error && <p role="alert">{error}</p>}
      </form>
    </ModalDlg>
  </>;
}
