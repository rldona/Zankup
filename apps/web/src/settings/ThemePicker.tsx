import { THEME_CHOICES, type MessageKey, type ThemeChoice } from '@zankup/core';

import { t } from '../i18n';
import { useSetTheme, useThemeChoice } from '../theme';

const NOTES: Partial<Record<ThemeChoice, MessageKey>> = {
  system: 'theme.systemNote',
  oled: 'theme.oledNote',
  highContrast: 'theme.highContrastNote',
  strava: 'theme.stravaNote',
  stravaDark: 'theme.stravaDarkNote',
};

/** The themes (OS-214), each drawn with its own colours; `notes` adds what sets some of them apart. */
export function ThemePicker({ notes = false }: { notes?: boolean }) {
  const current = useThemeChoice();
  const setTheme = useSetTheme();
  return (
    <div className="themes">
      {THEME_CHOICES.map((choice) => {
        const note = notes ? NOTES[choice] : undefined;
        return (
          <button
            key={choice}
            type="button"
            className="theme"
            aria-pressed={current === choice}
            onClick={() => setTheme(choice)}
          >
            {/* Each part has its own data-theme, so it takes that theme's variables. "System" is half of
                each of the two the device picks between. */}
            <span className="tprev" aria-hidden="true">
              {(choice === 'system' ? (['light', 'dark'] as const) : [choice]).map((theme) => (
                <span key={theme} data-theme={theme}>
                  <i />
                  <i />
                </span>
              ))}
            </span>
            <span className="tname">{t(`theme.${choice}`)}</span>
            {note && <span className="note">{t(note)}</span>}
          </button>
        );
      })}
    </div>
  );
}
