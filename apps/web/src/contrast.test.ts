import { themes, THEMES, type Theme, type ThemeName } from '@zankup/core';
import { describe, expect, it } from 'vitest';

/**
 * The web's own text pairs on every theme (docs/web-redesign.md: 4.5:1 for text). The tokens' pairs
 * are checked in packages/core/src/tokens/contrast.test.ts; these are the ones the flat redesign adds:
 * text on the page colour (--canvas), on --surface-2 (hover, selected, segments), and the primary
 * button, --canvas on --fg.
 */

/** WCAG 2.x relative luminance and contrast ratio of two #rrggbb colours. */
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const linear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** As apps/web/src/index.css sets --canvas: the theme's surface, its bg on these dark themes. */
const CANVAS_IS_BG: ThemeName[] = ['dark', 'oled', 'forest', 'stravaDark'];
const canvas = (name: ThemeName): string => {
  const theme: Theme = themes[name];
  return CANVAS_IS_BG.includes(name) ? theme.bg : theme.surface;
};

describe('the web’s text contrast (WCAG AA, 4.5:1)', () => {
  it('covers every theme', () => {
    expect(THEMES).toHaveLength(9);
  });

  it.each(THEMES)('%s passes', (name) => {
    const theme = themes[name];
    const page = canvas(name);
    const pairs: [label: string, fg: string, bg: string][] = [
      ['fg on canvas', theme.fg, page],
      ['muted on canvas', theme.muted, page],
      ['fg on surface-2', theme.fg, theme.surface2],
      ['muted on surface-2', theme.muted, theme.surface2],
      ['canvas on fg (primary button)', page, theme.fg],
    ];
    const failures = pairs
      .filter(([, fg, bg]) => contrast(fg, bg) < 4.5)
      .map(([label, fg, bg]) => `${label}: ${contrast(fg, bg).toFixed(2)} < 4.5`);
    expect(failures).toEqual([]);
  });
});
