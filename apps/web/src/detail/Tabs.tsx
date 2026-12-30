/** The activity's parts, one at a time: tabs that the arrow keys walk through. */
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

export type Tab = {
  key: string;
  label: string;
  /** Two columns where there is room; one that draws nothing leaves its place to the other. */
  left: ReactNode;
  right?: ReactNode;
};

export function Tabs({ tabs, label }: { tabs: Tab[]; label: string }) {
  const id = useId();
  const [chosen, setChosen] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const at = Math.max(
    0,
    tabs.findIndex((tab) => tab.key === chosen),
  );
  const current = tabs[at];
  if (!current) return null;
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const to =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? tabs.length - 1
          : step && (at + step + tabs.length) % tabs.length;
    const next = to == null ? undefined : tabs[to];
    if (!next) return;
    event.preventDefault();
    setChosen(next.key);
    list.current?.querySelectorAll<HTMLElement>('[role=tab]')[to ?? 0]?.focus();
  };
  return (
    <>
      {tabs.length > 1 && (
        <div className="atabs" role="tablist" aria-label={label} ref={list} onKeyDown={onKeyDown}>
          {tabs.map((tab, i) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              id={`${id}-${tab.key}`}
              aria-selected={i === at}
              aria-controls={`${id}-panel`}
              tabIndex={i === at ? 0 : -1}
              onClick={() => setChosen(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}
      <div
        // A new panel for each tab, so nothing of one (a chart, its size) carries over to the next.
        key={current.key}
        className="apanel"
        id={`${id}-panel`}
        role={tabs.length > 1 ? 'tabpanel' : undefined}
        aria-labelledby={tabs.length > 1 ? `${id}-${current.key}` : undefined}
      >
        <div className="acol">{current.left}</div>
        <div className="acol">{current.right}</div>
      </div>
    </>
  );
}
