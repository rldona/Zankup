/**
 * A screen with nothing to show, because nothing is there yet or because something failed: what happened
 * in a sentence, what to do about it and a drawing, on the deep band of every section.
 */
import type { ReactNode } from 'react';

import '../home/home.css';
import './empty.css';

export function EmptyBand({
  title,
  lead,
  actions,
  art,
  tall = false,
  alert = false,
  children,
}: {
  title: string;
  lead?: string;
  /** Links and buttons; the first to take is `.primary`. */
  actions?: ReactNode;
  art: ReactNode;
  /** The band is the whole screen: nothing goes under it. */
  tall?: boolean;
  alert?: boolean;
  /** Under the lead, before the actions. */
  children?: ReactNode;
}) {
  return (
    <section className={tall ? 'hero emptyhero tall' : 'hero emptyhero'} role={alert ? 'alert' : undefined}>
      <div className="wrap emptyband">
        <div className="herotext">
          <h1>{title}</h1>
          {lead && <p className="lead">{lead}</p>}
          {children}
          {actions && <div className="bandactions">{actions}</div>}
        </div>
        <div className="emptyart">{art}</div>
      </div>
    </section>
  );
}
