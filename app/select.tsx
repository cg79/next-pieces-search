"use client";
import { useEffect, useId, useRef, useState } from "react";

export type SelectOption = { value: string; label: string };

export default function Select({
  value,
  onChange,
  options,
  disabled,
  ariaLabel,
  placeholder = "Alege…",
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  disabled?: boolean;
  ariaLabel?: string;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const id = useId();
  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = options[selectedIndex];

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function show() {
    if (disabled || !options.length) return;
    setActive(Math.max(selectedIndex, 0));
    setOpen(true);
  }
  function choose(index: number) {
    const option = options[index];
    setOpen(false);
    if (option && option.value !== value) onChange(option.value);
  }
  function move(index: number) {
    setActive(Math.min(options.length - 1, Math.max(0, index)));
  }
  function onKeyDown(e: React.KeyboardEvent) {
    if (disabled) return;
    const key = e.key;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(key)) { e.preventDefault(); show(); }
      return;
    }
    if (key === "ArrowDown") { e.preventDefault(); move(active + 1); }
    else if (key === "ArrowUp") { e.preventDefault(); move(active - 1); }
    else if (key === "Home") { e.preventDefault(); move(0); }
    else if (key === "End") { e.preventDefault(); move(options.length - 1); }
    else if (key === "Enter" || key === " ") { e.preventDefault(); choose(active); }
    else if (key === "Escape") { e.preventDefault(); setOpen(false); }
    else if (key === "Tab") setOpen(false);
    else if (key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now();
      typed.current.text = (now - typed.current.at > 700 ? "" : typed.current.text) + key.toLowerCase();
      typed.current.at = now;
      const found = options.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.text));
      if (found >= 0) setActive(found);
    }
  }

  return (
    <div className={`select${open ? " open" : ""}`} ref={root}>
      <button
        type="button"
        className="select-trigger"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
      >
        <span className={selected ? "" : "select-placeholder"}>{selected ? selected.label : placeholder}</span>
        <svg className="select-chevron" viewBox="0 0 12 8" aria-hidden="true" fill="none">
          <path d="M1 1.5 6 6.5 11 1.5" />
        </svg>
      </button>
      {open && (
        <ul className="select-menu" role="listbox" id={`${id}-list`} ref={list} aria-label={ariaLabel}>
          {options.map((option, index) => (
            <li
              key={option.value}
              id={`${id}-${index}`}
              role="option"
              aria-selected={option.value === value}
              className={`select-option${index === active ? " active" : ""}${option.value === value ? " selected" : ""}`}
              onPointerEnter={() => setActive(index)}
              onClick={() => choose(index)}
            >
              <span>{option.label}</span>
              <svg className="select-check" viewBox="0 0 12 10" aria-hidden="true" fill="none">
                <path d="M1 5.2 4.3 8.5 11 1.5" />
              </svg>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
