# Web redesign prototypes: look and feel (Dec 2026)

Static pages for the web's new look: 40 screens of `apps/web` at desktop width, redrawn flat and
typographic. They follow the earlier mockups in [`../web`](../web/README.md), which fixed structure and
navigation; these fix **how it looks**. The plan to build them is in
[`docs/web-redesign.md`](../../web-redesign.md).

Open `index.html` in a browser. Links between screens work, and the selector at the bottom right
switches between the nine themes (the values are those of `packages/core/src/tokens/tokens.json`).

## What they are and are not

- A visual and layout reference. Build with the app's components, tokens and icons, not by copying the
  inline styles or the class names in `proto.css`.
- Desktop only (fluid from about 900 px). Phone and tablet keep today's structure and take the same
  visual system; they are not drawn.
- Figures are the owner's real ones on 4 Dec 2026. Chart shapes (sparklines, pace, sleep stages, trends)
  are illustrative. The email, keys and weight are placeholders on purpose.
- Icons in the rail are stand-ins; keep the app's Material Symbols.

## Files

| File | Screen | Route | Source |
| --- | --- | --- | --- |
| `inicio.html` | Home | `/` | `routes/Home.tsx`, `home/Widgets.tsx`, `week/WeekHeader.tsx` |
| `actividades.html` | Activities | `/activities` | `routes/Feed.tsx` |
| `actividad.html` | Activity | `/activities/:id` | `routes/Activity.tsx`, `detail/*` |
| `actividad-coincidentes.html` | Matched activities | `/activities/:id/matches` | `routes/Matches.tsx` |
| `actividad-analisis.html` | Workout analysis | `/activities/:id/analysis` | `routes/Analysis.tsx` |
| `buscar.html` | Search | `/search` | `routes/Search.tsx` |
| `sincronizacion.html` | Sync | `/sync` | `routes/Sync.tsx` |
| `progreso.html` | Progress | `/progress` | `routes/Progress.tsx` |
| `progreso-volumen.html` | Volume | `/progress/volume` | `progress/volume/VolumePage.tsx` |
| `progreso-registro.html` | Training log | `/progress/log` | `progress/volume/Log.tsx` |
| `progreso-fitness.html` | Fitness | `/progress/fitness` | `progress/Fitness.tsx`, `progress/fitness/FitnessViews.tsx` |
| `progreso-esfuerzo.html` | Relative effort | `/progress/effort` | `progress/fitness/EffortViews.tsx` |
| `progreso-predicciones.html` | Predictions | `/progress/predictions` | `progress/fitness/PredictionViews.tsx` |
| `progreso-zonas.html` | Training zones | `/progress/zones` | `progress/zones/TrainingZones.tsx` |
| `progreso-destrezas.html` | Skills | `/progress/skills` | `progress/zones/Skills.tsx` |
| `progreso-mejores-tiempos.html` | Bests | `/progress/bests` | `progress/zones/Bests.tsx` |
| `progreso-mensuales.html` | Monthly | `/progress/monthly` | `progress/more/Monthly.tsx` |
| `objetivos.html` | Goals | `/goals` | `routes/Goals.tsx` |
| `salud.html` | Health | `/health` | `routes/Health.tsx`, `health/*` |
| `salud-peso.html` | Weight | `/health/weight` | `health/Weight.tsx` |
| `calendario.html` | Training calendar | `/stats/calendar` | `routes/Training.tsx` |
| `tu.html` | You | `/profile` | `routes/Profile.tsx` |
| `estadisticas.html` | Stats | `/stats` | `routes/Stats.tsx`, `stats/*` |
| `estadisticas-anio-a-anio.html` | Year by year | `/stats/years` | `routes/Years.tsx` |
| `estadisticas-mapa-de-calor.html` | Heatmap | `/stats/heatmap` | `routes/Training.tsx` |
| `resumen.html` | Month and year review | `/review/:period` | `routes/Review.tsx` |
| `rutas.html` | Routes and segments | `/routes`, `/segments` | `routes/Training.tsx` |
| `estimaciones.html` | Estimates | `/estimates` | `routes/Estimates.tsx` |
| `material.html` | Gear | `/gear` | `routes/Library.tsx` |
| `importar.html` | Import | `/settings/import` | `routes/Library.tsx` |
| `notificaciones.html` | Notifications | `/notifications` | `routes/Notifications.tsx` |
| `coach.html` | Coach | `/coach` | `routes/Coach.tsx` |
| `ajustes.html` | Settings, General | `/settings` | `routes/Settings.tsx` |
| `ajustes-pulso.html` | Settings, Heart rate and zones | `/settings/heart` | `routes/Settings.tsx` |
| `ajustes-notificaciones.html` | Settings, Notifications | `/settings/notifications` | `settings/Notifications.tsx` |
| `ajustes-coach.html` | Settings, Coach and MCP | `/settings/ai` | `settings/Ai.tsx`, `settings/Mcp.tsx` |
| `ajustes-privacidad.html` | Settings, Privacy zones | `/settings/privacy` | `settings/Privacy.tsx` |
| `ajustes-salud.html` | Settings, Health | `/settings/health` | `settings/Health.tsx` |
| `ajustes-datos.html` | Settings, Your data | `/settings/data` | `routes/Settings.tsx` |
| `ajustes-cuenta.html` | Settings, Account | `/settings/account` | `routes/Settings.tsx` |

Source paths are under `apps/web/src/`.

Not drawn: sign-in, setup and recovery, a shared activity (`/s/:token`), one route and one segment,
Progress's data sources, the chart catalogue, and every phone and tablet width.
