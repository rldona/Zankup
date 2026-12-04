import type { CSSProperties, ReactNode } from 'react';

/** A sport as its 8 px dot in the sport's colour, before its name (docs/web-redesign.md). */
export function SportDot({ sport }: { sport: string }) {
  return <i className="sdot" aria-hidden="true" style={{ '--sport': `var(--${sport})` } as CSSProperties} />;
}

/**
 * A table that scrolls sideways on a narrow screen instead of wrapping inside its cells; reachable with
 * the keyboard, so it can be scrolled without a mouse.
 */
export function TableScroll({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="tablescroll" role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}
