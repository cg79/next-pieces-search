"use client";
import Checkbox from "./checkbox";
export default function AgentToggle({ checked, available, busy, onChange }: {
  checked: boolean;
  available: boolean;
  busy: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="agent-option">
      <Checkbox checked={checked} disabled={busy || (!available && !checked)} onChange={onChange}>
        Folosește AI agent
      </Checkbox>
      {!available && <small>Autentifică-te în Claude Code din tabul „Agent Claude”.</small>}
    </div>
  );
}
