/**
 * Skills on Progress (OS-1004), as the app's and Strava's, drawn flat for the web
 * (docs/web-redesign.md): a rider's best power over twelve durations as a power curve (the last eight
 * weeks in the accent over all time in the muted colour, or all time alone), the same watts in a table
 * (a click opens the duration's nine levels for the rider's weight in a dialog) and each skill's level
 * as a thin bar, unfolding to its durations. The row on Progress shows the strongest skill.
 */
import {
  DURATIONS,
  durationLabel,
  LEVELS,
  levelAt,
  levelName,
  levelWatts,
  SKILLS,
  skillLevel,
  strongest,
  type MessageKey,
  type Skill,
} from '@zankup/core';
import { useMemo, useState } from 'react';

import { EChart } from '../../charts/EChart';
import { Modal } from '../../detail/Tools';
import { locale, t } from '../../i18n';
import { MaterialIcon } from '../../MaterialIcon';
import { Bone, ChartSkeleton, Pulse } from '../../Skeleton';
import { useResolvedTheme } from '../../theme';
import { InfoTip } from '../../ui';
import { palette } from '../fitness/data';
import { IndicatorRow, IndicatorSkeleton } from '../rows';
import { useSkills } from './data';

type Span = 'recent' | 'all';

const levelLabel = (level: number) => t(`progress.level.${level}` as MessageKey);
const watts = (w: number) => `${Math.round(w).toLocaleString(locale)} W`;

export function SkillsCard() {
  const skills = useSkills();
  if (skills.isPending) return <IndicatorSkeleton />;
  const best = strongest(skills.recent, skills.weight);
  return (
    <IndicatorRow
      to="/progress/skills"
      name={t('progress.skills')}
      note={best ? t('progress.last8Weeks') : t('progress.noSkills')}
      value={best ? watts(best.watts) : '–'}
      change={best ? `${t(`progress.skill.${best.skill}`)} · ${durationLabel(best.duration)}` : undefined}
      values={DURATIONS.flatMap((d) => {
        const w = skills.recent.get(d);
        return w ? [w] : [];
      })}
      label={`${t('progress.skills')}${best ? `: ${watts(best.watts)}` : ''}`}
    />
  );
}

function SpanSwitch({ span, onChange }: { span: Span; onChange: (span: Span) => void }) {
  return (
    <div className="seg pk-span" role="group" aria-label={t('progress.skills')}>
      {(['recent', 'all'] as const).map((s) => (
        <button key={s} type="button" aria-pressed={s === span} onClick={() => onChange(s)}>
          {t(`progress.skillSpan.${s}`)}
        </button>
      ))}
    </div>
  );
}

/**
 * The power curve: the best watts at each duration, one point per duration evenly spaced (15 s to 1 h),
 * the span shown in the accent and, for the last eight weeks, all time behind it in the muted colour.
 */
function PowerCurve({ shown, behind }: { shown: Map<number, number>; behind: Map<number, number> | null }) {
  const theme = useResolvedTheme();
  const option = useMemo(() => {
    const c = palette(theme);
    const line = (bests: Map<number, number>) => DURATIONS.map((d) => bests.get(d) ?? null);
    return {
      grid: { left: 8, right: 56, top: 14, bottom: 26 },
      tooltip: {
        trigger: 'axis',
        valueFormatter: (v: number | null) => (v == null ? '–' : watts(v)),
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: DURATIONS.map((d) => durationLabel(d)),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: c.muted, fontSize: 12 },
      },
      yAxis: {
        type: 'value',
        position: 'right',
        scale: true,
        splitNumber: 2,
        axisLabel: { color: c.muted, fontSize: 12, formatter: (v: number) => watts(v) },
        splitLine: { lineStyle: { color: c.line } },
      },
      series: [
        ...(behind
          ? [
              {
                id: 'all',
                name: t('progress.skillSpan.all'),
                type: 'line',
                data: line(behind),
                symbol: 'none',
                lineStyle: { color: c.muted, width: 1.5 },
              },
            ]
          : []),
        {
          id: 'shown',
          name: t(`progress.skillSpan.${behind ? 'recent' : 'all'}`),
          type: 'line',
          data: line(shown),
          symbol: 'circle',
          symbolSize: 6,
          showSymbol: false,
          lineStyle: { color: c.accent, width: 1.5 },
          itemStyle: { color: c.accent },
        },
      ],
    };
  }, [theme, shown, behind]);
  const first = DURATIONS[0] ?? 0;
  const last = DURATIONS.at(-1) ?? 0;
  return (
    <EChart
      option={option}
      theme={theme}
      height={220}
      className="pk-curve"
      summary={`${t('progress.powerCurve')}: ${durationLabel(first)} ${shown.get(first) ? watts(shown.get(first) ?? 0) : '–'} → ${durationLabel(last)} ${shown.get(last) ? watts(shown.get(last) ?? 0) : '–'}`}
    />
  );
}

/** Each duration's watts, six to a table; a duration opens its levels. */
function PowerTable({
  durations,
  bests,
  onPick,
}: {
  durations: readonly number[];
  bests: Map<number, number>;
  onPick: (duration: number) => void;
}) {
  return (
    <div className="pscroll">
      <table className="pk-table">
        <thead>
          <tr>
            <th>{t('progress.duration')}</th>
            {durations.map((d) => (
              <th key={d} className="num">
                {durationLabel(d)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="note">{t('progress.power')}</td>
            {durations.map((d) => {
              const w = bests.get(d);
              return (
                <td key={d} className="num">
                  <button
                    type="button"
                    className="link pk-watts"
                    aria-label={`${durationLabel(d)}: ${w ? watts(w) : '–'}`}
                    onClick={() => onPick(d)}
                  >
                    {w ? watts(w) : '–'}
                  </button>
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function SkillsPage() {
  const skills = useSkills();
  const [span, setSpan] = useState<Span>('recent');
  const [open, setOpen] = useState<Skill | null>(null);
  // The duration whose levels are open (clicking its watts), as Strava's.
  const [picked, setPicked] = useState<number | null>(null);
  const bests = span === 'recent' ? skills.recent : skills.all;
  const half = Math.ceil(DURATIONS.length / 2);

  return (
    <section className="page pk-page">
      <div className="titlebar">
        <h1>{t('progress.skills')}</h1>
        <div className="pactions">
          <SpanSwitch span={span} onChange={setSpan} />
          <InfoTip text={t('progress.skillsInfo')} />
        </div>
      </div>
      <div className="ptwo">
        <section aria-labelledby="pk-curve">
          <h2 id="pk-curve">{t('progress.powerCurve')}</h2>
          {skills.isPending ? (
            <Pulse>
              <ChartSkeleton height={220} />
              <Bone height={80} style={{ marginTop: 16 }} />
            </Pulse>
          ) : (
            <>
              <PowerCurve shown={bests} behind={span === 'recent' ? skills.all : null} />
              <div className="pk-tables">
                <PowerTable durations={DURATIONS.slice(0, half)} bests={bests} onPick={setPicked} />
                <PowerTable durations={DURATIONS.slice(half)} bests={bests} onPick={setPicked} />
              </div>
            </>
          )}
          {!skills.hasWeight && !skills.isPending && (
            <p className="pfoot">{t('progress.skillsNoWeight', { kg: skills.weight })}</p>
          )}
        </section>
        <aside aria-labelledby="pk-levels">
          <h2 id="pk-levels">{t('progress.levels')}</h2>
          <div className="hrows">
            {SKILLS.map(({ skill, durations }) => {
              const levels = durations.map((d) => levelAt(bests.get(d) ?? 0, d, skills.weight));
              const level = skillLevel(levels);
              const unfolded = open === skill;
              return (
                <div key={skill} className="pk-skill">
                  <button
                    type="button"
                    className="hrow pk-skillrow"
                    aria-expanded={unfolded}
                    onClick={() => setOpen(unfolded ? null : skill)}
                  >
                    <b>{t(`progress.skill.${skill}`)}</b>
                    <span className="note">
                      {level > 0
                        ? `${levelLabel(levelName(level))} · ${t('progress.levelN', { level: levelName(level) })}`
                        : t('progress.noLevel')}
                    </span>
                    <MaterialIcon name={unfolded ? 'keyboard_arrow_up' : 'keyboard_arrow_down'} />
                    <LevelBar level={level} />
                  </button>
                  {unfolded && (
                    <ul className="pk-durations">
                      {durations.map((d, i) => (
                        <li key={d}>
                          <span>{durationLabel(d)}</span>
                          <span className="num">{bests.get(d) ? watts(bests.get(d) ?? 0) : '–'}</span>
                          <LevelBar level={levels[i] ?? 0} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
          <p className="pfoot">{t('progress.skillsScale', { levels: LEVELS })}</p>
        </aside>
      </div>
      {picked != null && (
        <Modal
          title={t('progress.skillPower', { duration: durationLabel(picked) })}
          onClose={() => setPicked(null)}
          className="pk-modal"
        >
          <DurationLevels
            duration={picked}
            span={span}
            recent={skills.recent}
            all={skills.all}
            weight={skills.weight}
          />
        </Modal>
      )}
    </section>
  );
}

/** A level as a thin bar: the share of the nine levels reached, in the accent. */
function LevelBar({ level }: { level: number }) {
  return (
    <span className="thinbar pk-bar" aria-hidden="true">
      <i style={{ width: `${(Math.min(level, LEVELS) / LEVELS) * 100}%` }} />
    </span>
  );
}

/**
 * One duration's levels, as Strava's sheet: the nine levels from the best down, the watts each needs at
 * the rider's weight and, for the rider's best (of the last eight weeks or of all time), its level
 * highlighted and how many watts each level above is away.
 */
function DurationLevels({
  duration,
  span: first,
  recent,
  all,
  weight,
}: {
  duration: number;
  span: Span;
  recent: Map<number, number>;
  all: Map<number, number>;
  weight: number;
}) {
  const [span, setSpan] = useState<Span>(first);
  const best = (span === 'recent' ? recent : all).get(duration) ?? 0;
  const mine = best > 0 ? levelName(levelAt(best, duration, weight)) : 0;
  return (
    <div className="pk-levels">
      <p>{t('progress.skillSheetIntro', { kg: Math.round(weight) })}</p>
      <SpanSwitch span={span} onChange={setSpan} />
      <table>
        <thead>
          <tr>
            <th>{t('progress.levels')}</th>
            <th>{t('progress.power')}</th>
            <th>{t('progress.yourBest')}</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: LEVELS }, (_, i) => LEVELS - i).map((level) => {
            const need = levelWatts(level, duration, weight);
            const here = level === mine;
            return (
              <tr key={level} className={here ? 'here' : undefined} aria-current={here ? 'true' : undefined}>
                <td>{levelLabel(level)}</td>
                <td className="num">{level === 1 ? '–' : watts(need)}</td>
                <td className="num">
                  {here ? watts(best) : best > 0 && level > mine ? `+${watts(need - best)}` : ''}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
