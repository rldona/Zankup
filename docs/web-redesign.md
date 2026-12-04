# Web redesign: a mature look and feel (Dec 2026)

The web app works well and answers fast; what it lacks is a grown-up look. Today it reads as a board of
widgets: everything is a white card of the same weight, shapes are very round and a dozen saturated
colours share each screen. This document is the plan to change **only the look and the layout** of
`apps/web`, screen by screen, to the prototypes in
[`docs/prototypes/redesign`](prototypes/redesign/README.md) (open `index.html` there).

Decided with the owner on 4 Dec 2026. Structure and navigation stay as built from
[`docs/prototypes/web`](prototypes/web/README.md).

## Scope

In:

- Every signed-in screen of `apps/web` and its sub-screens (the 40 in the prototypes' table).
- The ten theme choices: system plus the nine themes in `tokens.json`. All stay, and every screen must
  look right in each of them, light and dark.
- Phone and tablet widths: same structure as today (tab bar under 600 px, rail from 600 px), taking the
  new visual system. They have no prototype; apply the same rules and keep what the earlier mockups fixed.

Out:

- Behaviour, data, API, routes, copy and i18n keys. No feature is added or removed, with the exceptions
  listed under "Changes that are more than paint".
- `apps/android`, `apps/mobile` and the backend.
- Sign-in, setup, recovery and the shared activity page: only what they inherit from the base styles.

## Rules for the work

- Web only. `packages/core/src/tokens/tokens.json` is shared with the Android apps: **do not change its
  values**. What the web needs differently goes in `apps/web` (as `--radius` already does in
  `index.css`). If a shared helper must change (`chartTheme`, `ZONE_SCALES`), add a web-side option
  instead of changing what Android gets.
- Build with the existing components, tokens, Material Symbols and i18n. The prototypes' inline styles
  and `proto.css` class names are not to be copied.
- No behaviour change. Every existing test keeps passing: `make check` (lint, types, vitest) and the
  Playwright flows with axe (`pnpm --filter @zankup/web e2e`). Update a test only where it asserts markup
  that this plan changes on purpose.
- Contrast: text 4.5:1 on every theme (`packages/core/src/tokens/contrast.test.ts` is the model). The
  accent is for marks, bars and the current item, not for body text or links.
- One block = one branch = one PR, as the roadmap's working rules. English for commits, PRs, branches
  and comments. Commits are authored by the repository owner only: no co-author trailers and no
  tool attribution in commits or PR descriptions.
- Remove the CSS a block makes dead in the same PR. `index.css` is 6790 lines; it should shrink.

## The visual system

These are the rules every screen follows. Prototype variable names differ slightly from the tokens:
`--bg` there is the theme's `surface`, `--soft` is `surface2`, `--str` is `strength`.

### Surfaces

- One surface. The page is the theme's `surface`; sections are separated by 1 px `--line` hairlines and
  white space, not by cards on a grey `--bg`. The light themes lose their grey page background on the web.
- A box (1 px line, 8 px radius) is kept only for what is an object or a canvas: maps, the theme
  picker's tiles, menus, dialogs, sheets and form fields.
- No shadows on the page. Menus, dialogs and what floats over a map keep theirs.
- `surface2` is for the hover and selected states, track backgrounds and the calendar's weekly column.

### Shape

- Three radii: 4 px for controls (buttons, fields, segmented controls, tags), 8 px for boxes, and a full
  circle only for avatars, sport dots and switches. No pill buttons or pill chips.
- Sport is shown by an 8 px dot in the sport's colour before the name, or by the app's icon in the
  foreground colour. No tinted icon squares and no filled coloured circles.

### Type

- System font stack, as now. Five sizes: 12 (labels), 13 (secondary), 15 (body and values), 20 (titles
  and key figures), 28 to 44 (one or two hero figures per screen).
- Two weights: 400 and 600. `font-variant-numeric: tabular-nums` on everything numeric.
- Section headings are 13 px, 600, in `--muted`. Labels are sentence case, never upper case.
- Numbers in tables are right-aligned; units stay with the number.

### Colour

- Interface in neutrals (`fg`, `muted`, `line`, `surface`, `surface2`) plus the theme's `accent`.
- The accent marks: the current navigation item (a 2 px bar and the icon), the selected segment (2 px
  under it), progress bars, today, the selected item, and the one series a chart is about.
- Sport colours (`run`, `ride`, `strength`, `walk`, `row`, `swim`) only in the dot, the route on a map
  and stacked volume bars.
- Good and bad change: `walk` and `row` colours respectively, only on the delta figure, always with an
  arrow or a sign so colour is not the only cue. Do not paint a neutral fact red (the week's
  "-70 %" on a Thursday becomes "1 h 04 of 3 h 34 usual").
- Scales (zones, sleep stages, year-by-year lines, heatmap) use one hue from light to dark, not one hue
  per step. Zones already have `ZONE_SCALES`; use it everywhere and retire `--zone-1..5` on the web.
  Sleep stages: four steps of `--sleep-deep`'s hue. Past years: `muted`; the current year: `accent`.

### Controls

- Buttons: 36 px high, 4 px radius, 1 px line. One primary per screen (filled with `fg`, text in
  `surface`); the rest outlined. A third or later action goes in an overflow menu.
- Segmented control (sport, period, metric): joined buttons in one 1 px box; the selected one has
  `surface2` and a 2 px accent underline. It replaces the chip rows and the orange pill tabs.
- Fields and selects: 40 px high, 4 px radius, label above in 12 px, help below in 12 px.
- Lists that navigate: full-width rows, 1 px line between, a chevron on the right.

### Charts

- Lines 1.5 px, no point markers except the hovered and the last point. No area fill, except the
  elevation profile behind pace (in `surface2`).
- Three hairline gridlines at most; axis labels 12 px `muted`.
- No legend when a title or direct labels can say it; no dual axes: stack small charts sharing the x axis.
- One colour per chart's subject (accent) and neutrals for what it is compared with.
- Tooltips: `surface`, 1 px line, 4 px radius, tabular figures.
- Apply through the ECharts themes registered in `apps/web/src/charts/echarts.ts` and the static charts
  in `charts/static.tsx` and `Sparkline.tsx`, so each chart does not restyle itself.

### Layout

- The rail stays at its width and items. Current item: 2 px accent bar on the inside edge, icon in
  accent, label in `fg` 600; no tinted block.
- Every screen: title on the left (20 px), its actions on the right, same height everywhere. Home shows
  its title like the others on rail widths (the wordmark stays on the phone).
- Content uses `--page-max` (1200 px). From 1200 px most screens are two columns: the main one (about
  3/5) and a side one (about 2/5) for context; under that they stack.
- Vertical rhythm: 40 px between sections, 14 px row padding.

## Screen by screen

Each line: what stays, then what changes. The prototype is the reference for layout.

| Screen | Stays | Changes |
| --- | --- | --- |
| Shell | Rail, tab bar, breakpoints, thin scrollbars | Current-item style; one header pattern |
| Home | This week, metrics, last 7 days | Two columns; hero figure for the week; day strip with text; the four rainbow gauges become rows (figure, note, sparkline); steps shown once; adds last activity and the Coach's line |
| Activities | Search, sport filter, months with totals, goal-reached tag, sync | A dense table on rail widths (date, name, sport, distance, time, pace, HR); thumbnails only for routes, none for strength. Phone keeps cards, restyled |
| Activity | Map with replay, sticky title, figure strip, splits, charts, every section | Bigger figures; thin split bars in neutral with fastest and slowest marked; the six stacked cards (coach, fitness, matches, effort, goals) become a "Context" side column; one primary action plus overflow |
| Matches, Analysis | Chart, lists by year, split table | Neutral line; table rows; selected split in accent |
| Search | Every filter and column | Filters as a side column of fields; results as the Activities table |
| Sync | Everything | Result as figures; recent runs as a table |
| Progress | 12-week chart, every indicator | Indicators as a table (name, value, change, sparkline) instead of eleven cards; goals and bests in the side column; streak as text, no flame; medals out |
| Volume, Fitness, Monthly, Predictions | Controls and data | Hero figure, line without fill, segmented controls; predictions as a table |
| Training log | Weeks by days, totals, filters | A grid with a sport dot and the duration as text instead of coloured bubbles |
| Relative effort | Week navigation, range, activities | No blue card: figure, day bars in accent, range as a neutral band |
| Zones | Bars per zone, ranges, insight | One hue per scale; segmented sport filter |
| Skills | Durations, levels, period switch | See "Open decisions" |
| Bests | Tabs, distances, record, list by year | Table list; neutral chart |
| Goals | Goals, progress, last 12 weeks | Rows with a thin bar; one primary button |
| Health | Period, last night, today, trends, weight | One row of figures for today; stages in one hue on thin lanes; trends as stacked small charts without dual axes |
| Weight | Everything | Line without fill; history as a table |
| Calendar | Month grid, week column | Continuous hairline grid; activities as text with a dot; today by an accent bar |
| You | Almost all of it: this is the reference screen | Right-aligned figures; record dates in `muted`; menu without the items the rail already has |
| Stats | Period, summary, charts, bests, links | Summary as a table with change; form and fatigue as two lines; freshness out of the chart as figures |
| Year by year, Heatmap | Chart, map | Past years in `muted`, current in accent; heat in one hue |
| Review | Totals, consistency, hardest | Figures row and two side lists |
| Routes, Segments | Lists, empty state | Table (route, times, distance, best) |
| Estimates | Five estimates, predictions, history | Tables; one neutral chart |
| Gear | Items, mileage, defaults | Rows with a thin wear bar; retired ones dimmed |
| Import | Instructions, imports, comparison | Imports as a table; neutral scatter with the diagonal in accent |
| Notifications | Empty state | Centred empty state between hairlines |
| Coach | Weekly report, suggestions, input | Report as an article on the left, conversation on the right with the input at the bottom |
| Settings | Sections list with the open one beside it, every field | Hairline rows; fields in rows of two or three; the ten theme tiles kept, redrawn as bordered tiles with a small preview |

## Changes that are more than paint

Small, and all inside the web:

- Home adds "Last activity" and one line from the Coach's weekly report (data the app already loads).
- Home drops the duplicate steps (the row, the gauge and the 7-day strip become one row and one total).
- Activity: "Edit" and "Add photos" move behind the primary "Share" plus an overflow menu.
- You: Coach and Settings leave the menu on rail widths, where the rail has them.

## Blocks

Suggested order; each is a branch and a PR. Merge blocks 2 to 6 together if fewer production builds are
wanted, since block 1 carries most of the visible change.

1. **Foundations and frame.** Web-side variables (radii, type scale, spacing), base element styles
   (buttons, fields, selects, checkboxes, tables), the segmented control, hairline sections replacing
   `.panel` and card styles, chart themes, the rail's current item and the shared page header. After
   this every screen is already flatter. Then Home.
2. **Activities.** Feed, search, sync, the activity page, matches and analysis.
3. **Progress.** The tab, its nine pages and goals.
4. **Health and calendar.** Health, weight, the training calendar.
5. **You.** Profile, stats, years, heatmap, review, routes and segments, estimates, gear, import,
   notifications.
6. **Coach and settings.** Coach, the eight settings sections and the theme picker.
7. **Small widths and clean-up.** Phone and tablet pass on every screen, dead CSS removed, axe and
   contrast on all nine themes, Lighthouse as `package.json`'s script.

Done, for each block: the screens match their prototypes at 1440 px in light and dark, hold together in
the other seven themes, work at 390 and 834 px, and `make check` and the e2e flows pass.

## Open decisions

To confirm with the owner before building them:

- **Skills.** The prototype replaces the coloured radar with a power curve, a table of durations and
  level bars. Alternative: keep the radar in one hue.
- **Training log.** The prototype uses text and a dot per day instead of sized bubbles, which loses the
  at-a-glance size of each session. Alternative: keep bubbles, in neutral with the sport's dot.
- **Stats, freshness.** Removed from the chart as bars; confirm it reads well as figures.
- **Default theme.** The brand guide's accent is the green of `light` and `dark`; the owner uses
  `strava`. Nothing changes here unless the default should.
