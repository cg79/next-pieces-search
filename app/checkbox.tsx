import type { ReactNode } from "react";
export default function Checkbox({
  checked,
  onChange,
  disabled,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="checkbox">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="box" aria-hidden="true">
        <svg viewBox="0 0 12 10" fill="none">
          <path d="M1 5.2 4.3 8.5 11 1.5" />
        </svg>
      </span>
      <span>{children}</span>
    </label>
  );
}
