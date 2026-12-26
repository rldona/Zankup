import { SPORTS, type Sport } from '@zankup/core';

import { t } from './i18n';
import { SportIcon } from './SportIcon';

/** The sports someone does, any number of them (the Welcome and the profile). */
export function SportPicker({
  labelledBy,
  value,
  onChange,
}: {
  labelledBy: string;
  value: Sport[];
  onChange: (sports: Sport[]) => void;
}) {
  return (
    <div className="chips wrap" role="group" aria-labelledby={labelledBy}>
      {SPORTS.map((sport) => {
        const on = value.includes(sport);
        return (
          <button
            key={sport}
            type="button"
            className="chip"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((s) => s !== sport) : [...value, sport])}
          >
            <SportIcon sport={sport} />
            {t(`sport.${sport}`)}
          </button>
        );
      })}
    </div>
  );
}
