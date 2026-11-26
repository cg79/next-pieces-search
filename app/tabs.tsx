"use client";
import type { PropsWithChildren, ReactElement, ReactNode } from "react";
// Same API as FullSD's Tabs/Tab (controlled tabIndex/tabIndexChanged, idPrefix for nesting,
// renderTitle, disabled, visible), restyled with this app's CSS.
export interface TabProps {
  title: string;
  renderTitle?: () => ReactNode;
  disabled?: boolean;
  visible?: boolean;
}
export function Tab({ children }: PropsWithChildren<TabProps>) {
  return <>{children}</>;
}
export default function Tabs({
  children,
  tabIndex,
  tabIndexChanged,
  idPrefix = "tab",
}: {
  children: (ReactElement<TabProps> | false | null | undefined)[];
  tabIndex: number;
  tabIndexChanged: (index: number) => void;
  /** Keeps DOM ids unique when a Tabs is nested inside another Tabs. */
  idPrefix?: string;
}) {
  const tabs = children.filter(Boolean) as ReactElement<TabProps>[];
  return (
    <div className="tabs-root">
      <div role="tablist" className="tab-list">
        {tabs.map((tab, index) => (
          <button
            key={index}
            type="button"
            id={`${idPrefix}-${index}`}
            role="tab"
            aria-selected={tabIndex === index}
            aria-controls={`${idPrefix}-panel-${index}`}
            tabIndex={tabIndex === index ? 0 : -1}
            disabled={tab.props.disabled === true}
            hidden={tab.props.visible === false}
            onClick={() => tabIndexChanged(index)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft" && index > 0)
                tabIndexChanged(index - 1);
              else if (e.key === "ArrowRight" && index < tabs.length - 1)
                tabIndexChanged(index + 1);
            }}
          >
            {tab.props.renderTitle?.() ?? tab.props.title}
          </button>
        ))}
      </div>
      {tabs.map(
        (tab, index) =>
          index === tabIndex && (
            <div
              key={index}
              role="tabpanel"
              id={`${idPrefix}-panel-${index}`}
              aria-labelledby={`${idPrefix}-${index}`}
              className="tab-panel"
            >
              {tab}
            </div>
          ),
      )}
    </div>
  );
}
