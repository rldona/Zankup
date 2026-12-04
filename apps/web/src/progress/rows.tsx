/**
 * Progress's rows (docs/web-redesign.md, block 3): each indicator on Progress is a row of a table that
 * leads to its page (name and what it covers, the figure, how it changed, its trend), and the side
 * column's rows are a label and a figure. Built on Home's row patterns (.hrow, .hname, .hval).
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Trend } from '../charts/static';
import { MaterialIcon } from '../MaterialIcon';
import { Bone, Pulse } from '../Skeleton';
import './progress.css';

/** An indicator: its name and what it covers, the figure, the change, a trend and the way in. */
export function IndicatorRow({
  to,
  name,
  note,
  value,
  change,
  values = [],
  label,
}: {
  to: string;
  name: string;
  /** What the figure covers: "Last month", "This week". */
  note: ReactNode;
  value: ReactNode;
  change?: ReactNode;
  values?: number[];
  /** The row's name for screen readers: its name and its figure. */
  label?: string;
}) {
  return (
    <Link to={to} className="hrow indrow" aria-label={label}>
      <span className="hname">
        <b>{name}</b>
        <small>{note}</small>
      </span>
      <span className="hval num">
        <b>{value}</b>
      </span>
      <span className="indchange num">{change}</span>
      <span className="indtrend">{values.length > 1 && <Trend values={values} />}</span>
      <span className="hchev" aria-hidden="true">
        <MaterialIcon name="chevron_right" />
      </span>
    </Link>
  );
}

/** An indicator row while its data loads, at the row's real height. */
export function IndicatorSkeleton() {
  return (
    <Pulse className="hrow indrow">
      <span className="hname">
        <Bone width="60%" height={14} />
        <Bone width="40%" height={10} />
      </span>
      <Bone width="50%" height={18} />
    </Pulse>
  );
}

/**
 * A change with its sign, so colour is never the only cue: good news in the walk colour, bad in the row
 * colour, a neutral fact (or one with no good side) in the muted colour.
 */
export function Change({
  up,
  good,
  children,
}: {
  up: boolean;
  /** Whether the change is good news; left out, it is a neutral fact. */
  good?: boolean;
  children: ReactNode;
}) {
  const tone = good == null ? '' : good ? ' good' : ' bad';
  return (
    <span className={`pchange num${tone}`}>
      <i aria-hidden="true">{up ? '▲' : '▼'}</i> {children}
    </span>
  );
}

/** A section with its heading and, on the right, what goes with it ("Edit", "See all"). */
export function SideSection({
  id,
  title,
  right,
  children,
}: {
  id: string;
  title: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <div className="hhead">
        <h2 id={id}>{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}
