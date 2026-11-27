import type { ReactNode } from "react";
// Native <details>: keyboard, accessibility and no state. `open` is only the initial state.
export default function Collapse({ title, aside, open, className, children }: { title: ReactNode; aside?: ReactNode; open?: boolean; className?: string; children: ReactNode }) {
  return (
    <details className={className ? `collapse ${className}` : "collapse"} open={open}>
      <summary><span className="collapse-title">{title}</span>{aside && <span className="collapse-aside">{aside}</span>}</summary>
      <div className="collapse-body">{children}</div>
    </details>
  );
}
