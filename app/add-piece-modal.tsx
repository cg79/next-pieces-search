"use client";
import { useState } from "react";
import Checkbox from "./checkbox";
import ModalDlg from "./modal-dlg";
const FIELDS = [["pieceName", "Piesă"], ["code", "Cod"], ["brand", "Marcă"]] as const;
const empty = { pieceName: "", code: "", brand: "" };
export type NewPiece = typeof empty & { identification?: import("../lib/solocatalog-types").SoloSelection };
// "Adaugă piesă" dialog. "Rămâi deschis" keeps it open with cleared fields for the next piece.
export default function AddPieceModal({ isOpen, setIsOpen, onAdd }: { isOpen: boolean; setIsOpen: (open: boolean) => void; onAdd: (piece: NewPiece) => boolean }) {
  const [draft, setDraft] = useState(empty);
  const [stayOpen, setStayOpen] = useState(false);
  const [error, setError] = useState("");
  const valid = !!(draft.pieceName.trim() || draft.code.trim());
  async function accept() {
    if (!valid) return false;
    if (!onAdd({ pieceName: draft.pieceName.trim(), code: draft.code.trim(), brand: draft.brand.trim() })) {
      setError("Ai atins limita de 20 de piese.");
      return false;
    }
    setError("");
    setDraft(empty);
    if (stayOpen) {
      document.getElementById("add-piece-name")?.focus();
      return false;
    }
  }
  return (
    <ModalDlg title="Adaugă piesă" isOpen={isOpen} setIsOpen={setIsOpen} onAccept={accept} acceptButtonText="Adaugă" cancelButtonText="Renunță" acceptDisabled={!valid}>
      <div className="piece-fields" onKeyDown={(e) => { if (e.key === "Enter" && valid) { e.preventDefault(); void accept().then((keep) => { if (keep !== false) setIsOpen(false); }); } }}>
        {FIELDS.map(([key, label]) => (
          <label key={key}>
            {label}
            <input id={key === "pieceName" ? "add-piece-name" : undefined} maxLength={200} value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
          </label>
        ))}
      </div>
      <div className="modal-option"><Checkbox checked={stayOpen} onChange={setStayOpen}>Rămâi deschis</Checkbox></div>
      {error && <p role="alert">{error}</p>}
    </ModalDlg>
  );
}
