/**
 * A section with nothing of its own yet (OS-809): what it will hold, over a faded still picture with
 * sample data, and "Enable now", the only thing that responds, which opens the steps to turn it on. The
 * picture is drawn here from constants: it is not the real card, so it cannot be opened or read out and
 * asks the API for nothing.
 */
import {
  formatHoursMinutes,
  formatters,
  SAMPLE_ACTIVITIES,
  SAMPLE_FATIGUE,
  SAMPLE_FITNESS,
  SAMPLE_FTP,
  SAMPLE_GOAL,
  SAMPLE_HRV,
  SAMPLE_READINESS,
  SAMPLE_VO2,
  SAMPLE_VOLUME,
  SAMPLE_WEEK,
  sampleAsleep,
  sampleLanes,
  sampleNeed,
  SPORT_ICONS,
  type SampleNeed,
  type SampleSection,
  type SampleStage,
  type Welcome,
} from '@zankup/core';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import { Modal } from '../detail/Tools';
import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { usePrefs } from '../prefs';
import './sample.css';

const PLACES: Record<SampleNeed, string> = {
  activities: '/welcome?step=activities',
  efforts: '/welcome?step=activities',
  health: '/settings/health',
  goal: '/goals?new=1',
};

const STEPS = ['step1', 'step2', 'step3'] as const;

export function Sample({ section, state }: { section: SampleSection; state?: Welcome }) {
  const [open, setOpen] = useState(false);
  const need = sampleNeed(section);
  const title = t(`sample.${section}`);
  const Picture = PICTURES[section];
  const coming = !!state && need !== 'goal' && (state.garmin || (need !== 'health' && state.importing));
  return (
    <section className="panel sample" aria-labelledby={`sample-${section}`}>
      <header>
        <h2 id={`sample-${section}`}>{title}</h2>
        <span className="samplelabel">{t('sample.label')}</span>
      </header>
      <div className="samplepic" aria-hidden="true" inert>
        <Picture />
      </div>
      <button
        type="button"
        className="primary"
        aria-describedby={`sample-${section}`}
        onClick={() => setOpen(true)}
      >
        {t('sample.enable')}
      </button>
      {open && (
        <Modal title={t(`sample.${need}.title`)} onClose={() => setOpen(false)}>
          <ol className="samplesteps">
            {STEPS.map((s) => (
              <li key={s}>{t(`sample.${need}.${s}`)}</li>
            ))}
          </ol>
          {coming && <p className="note">{t('sample.coming')}</p>}
          <p className="actions">
            <Link className="primary button" to={PLACES[need]} onClick={() => setOpen(false)}>
              {t(`sample.${need}.action`)}
            </Link>
          </p>
        </Modal>
      )}
    </section>
  );
}

// --- the pictures -------------------------------------------------------------------------------------

const PICTURES: Record<SampleSection, () => ReactNode> = {
  week: WeekPicture,
  activities: ActivitiesPicture,
  volume: () => <Bars values={SAMPLE_VOLUME} colour="var(--run)" />,
  fitness: () => (
    <>
      <Lines
        lines={[
          { values: SAMPLE_FITNESS, colour: '#1c7ed6' },
          { values: SAMPLE_FATIGUE, colour: '#e64980' },
        ]}
      />
      <Key items={[[t('stats.ctl'), '#1c7ed6'] as const, [t('stats.atl'), '#e64980'] as const]} />
    </>
  ),
  estimates: EstimatesPicture,
  sleep: SleepPicture,
  heart: HeartPicture,
  goal: GoalPicture,
};

function useFormat() {
  const prefs = usePrefs();
  return useMemo(() => formatters(prefs), [prefs]);
}

const W = 300;
const H = 90;

function Bars({ values, colour }: { values: readonly number[]; colour: string | ((i: number) => string) }) {
  const max = Math.max(...values);
  const slot = W / values.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      {values.map((v, i) => {
        const h = Math.max(2, (v / max) * H);
        return (
          <rect
            key={i}
            x={i * slot + slot * 0.18}
            y={H - h}
            width={slot * 0.64}
            height={h}
            rx={2}
            fill={v === 0 ? 'var(--line)' : typeof colour === 'string' ? colour : colour(i)}
          />
        );
      })}
    </svg>
  );
}

function Lines({ lines }: { lines: { values: readonly number[]; colour: string }[] }) {
  const all = lines.flatMap((l) => l.values);
  const min = Math.min(...all);
  const max = Math.max(...all);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      {lines.map(({ values, colour }) => (
        <polyline
          key={colour}
          points={values
            .map(
              (v, i) =>
                `${((i / (values.length - 1)) * W).toFixed(1)},${(H - 4 - ((v - min) / (max - min)) * (H - 8)).toFixed(1)}`,
            )
            .join(' ')}
          fill="none"
          stroke={colour}
          strokeWidth={2.5}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}

function Key({ items }: { items: (readonly [string, string])[] }) {
  return (
    <p className="samplekey">
      {items.map(([label, colour]) => (
        <span key={label}>
          <i style={{ background: colour }} />
          {label}
        </span>
      ))}
    </p>
  );
}

function Figures({ items }: { items: [string, string][] }) {
  return (
    <p className="samplefigures">
      {items.map(([label, value]) => (
        <span key={label}>
          <small>{label}</small>
          <b className="num">{value}</b>
        </span>
      ))}
    </p>
  );
}

const total = (key: 'distance_m' | 'moving_s') => SAMPLE_ACTIVITIES.reduce((sum, a) => sum + a[key], 0);

function WeekPicture() {
  const format = useFormat();
  return (
    <>
      <Figures
        items={[
          [t('feed.title'), String(SAMPLE_ACTIVITIES.length)],
          [t('feed.stat.distance'), format.distance(total('distance_m'))],
          [t('feed.stat.time'), formatHoursMinutes(total('moving_s'))],
        ]}
      />
      <Bars
        values={SAMPLE_WEEK.map((d) => d.minutes)}
        colour={(i) => `var(--${SAMPLE_WEEK[i]?.sport ?? 'run'})`}
      />
    </>
  );
}

const ROUTES = [
  '6,50 18,30 34,36 46,14 66,10 80,26 72,46 52,54 30,58',
  '4,56 20,44 28,20 48,8 62,22 84,18 78,42 58,50 40,40',
  '8,14 24,8 40,20 60,12 82,30 70,52 46,48 26,58 12,38',
];

function ActivitiesPicture() {
  const format = useFormat();
  return (
    <ul className="sampleacts">
      {SAMPLE_ACTIVITIES.map((a, i) => (
        <li key={i} style={{ color: `var(--${a.sport})` }}>
          <MaterialIcon name={SPORT_ICONS[a.sport]} />
          <span>
            <small>{t(`sport.${a.sport}`)}</small>
            <b className="num">{format.distance(a.distance_m)}</b>
            <small className="num">{formatHoursMinutes(a.moving_s)}</small>
          </span>
          <svg viewBox="0 0 88 64" className="route">
            <polygon
              points={ROUTES[i]}
              fill="none"
              stroke="currentColor"
              strokeWidth={3}
              strokeLinejoin="round"
            />
          </svg>
        </li>
      ))}
    </ul>
  );
}

function Ring({ share, colour, children }: { share: number; colour: string; children: ReactNode }) {
  const r = 42;
  const length = 2 * Math.PI * r;
  return (
    <span className="samplering">
      <svg viewBox="0 0 100 100">
        <circle cx={50} cy={50} r={r} fill="none" stroke="var(--line)" strokeWidth={9} />
        <circle
          cx={50}
          cy={50}
          r={r}
          fill="none"
          stroke={colour}
          strokeWidth={9}
          strokeLinecap="round"
          strokeDasharray={`${share * length} ${length}`}
          transform="rotate(-90 50 50)"
        />
      </svg>
      <b className="num">{children}</b>
    </span>
  );
}

function EstimatesPicture() {
  return (
    <div className="samplerings">
      <span>
        <Ring share={(SAMPLE_VO2 - 30) / 40} colour="var(--run)">
          {SAMPLE_VO2}
        </Ring>
        <small>{t('home.vo2')}</small>
      </span>
      <span>
        <Ring share={0.55} colour="var(--ride)">
          {SAMPLE_FTP} W
        </Ring>
        <small>{t('home.ftp')}</small>
      </span>
    </div>
  );
}

const LANES: [SampleStage, string][] = [
  ['awake', '#ffa94d'],
  ['rem', '#9775fa'],
  ['light', '#74c0fc'],
  ['deep', '#364fc7'],
];

function SleepPicture() {
  const lane = H / LANES.length;
  return (
    <>
      <Figures items={[[t('health.asleep'), formatHoursMinutes(sampleAsleep() * 60)]]} />
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {sampleLanes().map(({ stage, from, to }, i) => {
          const row = LANES.findIndex(([s]) => s === stage);
          return (
            <rect
              key={i}
              x={from * W}
              y={row * lane + lane * 0.15}
              width={(to - from) * W}
              height={lane * 0.7}
              rx={2}
              fill={LANES[row]?.[1]}
            />
          );
        })}
      </svg>
      <Key items={LANES.map(([stage, colour]) => [t(`health.stage.${stage}`), colour] as const)} />
    </>
  );
}

function HeartPicture() {
  return (
    <>
      <Figures
        items={[
          [t('health.hrv'), `${SAMPLE_HRV.at(-1)} ms`],
          [t('health.readiness'), String(SAMPLE_READINESS.at(-1))],
        ]}
      />
      <Lines
        lines={[
          { values: SAMPLE_HRV, colour: '#12b886' },
          { values: SAMPLE_READINESS, colour: '#1c7ed6' },
        ]}
      />
      <Key items={[[t('health.hrv'), '#12b886'] as const, [t('health.readiness'), '#1c7ed6'] as const]} />
    </>
  );
}

function GoalPicture() {
  const format = useFormat();
  const share = SAMPLE_GOAL.current_m / SAMPLE_GOAL.target_m;
  return (
    <div className="samplegoal">
      <Ring share={share} colour="var(--accent)">
        {Math.round(share * 100)} %
      </Ring>
      <span>
        <small>
          {t('sample.month')} · {t('sport.run')}
        </small>
        <b className="num">
          {format.distance(SAMPLE_GOAL.current_m)} / {format.distance(SAMPLE_GOAL.target_m)}
        </b>
      </span>
    </div>
  );
}
