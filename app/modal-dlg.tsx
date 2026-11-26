"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
// Same API as FullSD's ModalDlg1 (title, isOpen, setIsOpen, onAccept, acceptButtonText, ...).
// onAccept may return false to keep the dialog open (e.g. on a save error).
export default function ModalDlg({
  title,
  isOpen,
  setIsOpen,
  onAccept,
  acceptButtonText = "Salvează",
  cancelButtonText = "Anulează",
  acceptDisabled = false,
  children,
}: {
  title: ReactNode;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  onAccept?: () => Promise<boolean | void>;
  acceptButtonText?: string;
  cancelButtonText?: string;
  acceptDisabled?: boolean;
  children?: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  // A drag that starts inside the panel and ends on the backdrop must not close it.
  const pressedBackdrop = useRef(false);
  useEffect(() => {
    if (isOpen) {
      setMounted(true);
      document.body.style.overflow = "hidden";
      requestAnimationFrame(() =>
        requestAnimationFrame(() => setVisible(true)),
      );
      return () => {
        document.body.style.overflow = "";
      };
    }
    setVisible(false);
    const timer = setTimeout(() => setMounted(false), 250);
    return () => clearTimeout(timer);
  }, [isOpen]);
  useEffect(() => {
    if (!isOpen || !mounted) return;
    const timer = setTimeout(
      () =>
        panel.current?.querySelector<HTMLElement>("input,textarea")?.focus(),
      80,
    );
    return () => clearTimeout(timer);
  }, [isOpen, mounted]);
  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setIsOpen(false);
      }
      if (e.key !== "Tab" || !panel.current) return;
      const items = [
        ...panel.current.querySelectorAll<HTMLElement>(
          "button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled])",
        ),
      ];
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    },
    [setIsOpen],
  );
  async function accept() {
    setAccepting(true);
    try {
      if ((await onAccept?.()) !== false) setIsOpen(false);
    } finally {
      setAccepting(false);
    }
  }
  if (!mounted) return null;
  return createPortal(
    <div
      className={`modal-backdrop${visible ? " visible" : ""}`}
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        pressedBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pressedBackdrop.current && e.target === e.currentTarget)
          setIsOpen(false);
      }}
      onKeyDown={onKeyDown}
    >
      <div ref={panel} className="modal-panel">
        <div className="modal-header">
          <h3>{title}</h3>
          <button
            type="button"
            className="secondary modal-close"
            aria-label="Închide"
            onClick={() => setIsOpen(false)}
          >
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
        <div className="modal-footer">
          <button
            type="button"
            className="danger"
            onClick={() => setIsOpen(false)}
          >
            {cancelButtonText}
          </button>
          {onAccept && (
            <button
              type="button"
              disabled={accepting || acceptDisabled}
              onClick={() => void accept()}
            >
              {acceptButtonText}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
