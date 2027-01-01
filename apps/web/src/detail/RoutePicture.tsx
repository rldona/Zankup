import { decodePolyline, mapStyle, routeThumbnail, themes, type Sport, type Theme } from '@zankup/core';
import type { GeoJSONSource, Map as MapLibre } from 'maplibre-gl';
import { useEffect, useMemo, useRef, useState } from 'react';

import { t } from '../i18n';
import { useResolvedTheme } from '../theme';
import { hasWebGL, loadMapLibre } from './maplibre';

/** The pointer runs over the list: the map only follows once it rests on a row. */
const REST_MS = 60;

/** How far below the screen a picture may be when its map starts: it is there on scrolling to it. */
const AHEAD = '800px';

type Point = [number, number];

const line = (coordinates: Point[]) => ({
  type: 'Feature' as const,
  properties: {},
  geometry: { type: 'LineString' as const, coordinates },
});

function boundsOf(points: Point[]): [Point, Point] {
  const lons = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  return [
    [Math.min(...lons), Math.min(...lats)],
    [Math.max(...lons), Math.max(...lats)],
  ];
}

/** The theme's map with the route already in it: one drawing, instead of the map and then the route. */
function styleWith(theme: Theme, points: Point[], colour: string) {
  const style = mapStyle(theme) as { sources: object; layers: object[] };
  const layout = { 'line-cap': 'round', 'line-join': 'round' };
  const layer = (id: string, paint: object) => ({ id, type: 'line', source: 'route', layout, paint });
  return {
    ...style,
    sources: { ...style.sources, route: { type: 'geojson', data: line(points) } },
    layers: [
      ...style.layers,
      layer('route-casing', { 'line-color': theme.surface, 'line-width': 7 }),
      layer('route', { 'line-color': colour, 'line-width': 4 }),
    ],
  };
}

/**
 * A small picture of a route on its map, which cannot be moved: Today's last activity and the preview
 * beside the list. The route's shape is there at once; the map covers it when it has loaded, so without
 * WebGL or while it loads the shape stays. One map is kept for all the routes it is given.
 */
export function RoutePicture({
  route,
  sport,
  width,
  height,
}: {
  route: string;
  sport: Sport;
  /** The shape's drawing box: its proportions are the picture's. */
  width: number;
  height: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const theme = useResolvedTheme();
  const colour = themes[theme][sport];
  const [webgl] = useState(hasWebGL);
  const [seen, setSeen] = useState(false);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [drawn, setDrawn] = useState<string | null>(null);
  const key = `${theme} ${sport} ${route}`;
  const points = useMemo(() => decodePolyline(route).map(([lat, lon]): Point => [lon, lat]), [route]);
  const latest = useRef({ points, colour, key });
  /** The route the map has finished drawing; null while it changes. */
  const settled = useRef<string | null>(null);
  useEffect(() => {
    latest.current = { points, colour, key };
  }, [points, colour, key]);

  // No map for a picture far from the screen, or in a list hidden behind an open activity.
  useEffect(() => {
    const element = box.current;
    if (!webgl || seen || !element) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setSeen(true);
      },
      // The page scrolls inside <main>: a margin around the window would not reach what it cuts off.
      { root: element.closest('main'), rootMargin: AHEAD },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [webgl, seen]);

  useEffect(() => {
    const element = box.current;
    if (!seen || !element) return;
    let disposed = false;
    let instance: MapLibre | null = null;
    loadMapLibre().then(
      (maplibre) => {
        if (disposed) return;
        const fit = { padding: 24, animate: false };
        const start = latest.current;
        const created = new maplibre.Map({
          container: element,
          style: styleWith(themes[theme], start.points, start.colour) as never,
          bounds: boundsOf(start.points),
          fitBoundsOptions: fit,
          attributionControl: { compact: true },
          interactive: false,
          fadeDuration: 0, // The names would take 300 ms to fade in, and the picture waits for them.
        });
        instance = created;
        // The shape under the map already says what it is.
        created.getCanvas().setAttribute('aria-hidden', 'true');
        created.on('resize', () => created.fitBounds(boundsOf(latest.current.points), fit));
        created.once('idle', () => {
          // The credits start folded behind their (i), as on the other maps.
          element.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
          settled.current = start.key;
          setDrawn(start.key);
          setMap(created);
        });
      },
      () => undefined, // Offline before the map was ever loaded: the shape stays.
    );
    return () => {
      disposed = true;
      instance?.remove();
      setMap(null);
    };
  }, [seen, theme]);

  // Another route on the same map.
  useEffect(() => {
    if (!map || points.length < 2 || settled.current === key) return;
    const done = () => {
      settled.current = key;
      setDrawn(key);
    };
    const timer = setTimeout(() => {
      settled.current = null;
      setDrawn(null);
      void map.getSource<GeoJSONSource>('route')?.setData(line(points));
      map.setPaintProperty('route', 'line-color', colour);
      map.fitBounds(boundsOf(points), { padding: 24, animate: false });
      map.once('idle', done);
    }, REST_MS);
    return () => {
      clearTimeout(timer);
      map.off('idle', done);
    };
  }, [map, points, colour, key]);

  return (
    <div className="routepicture" style={{ aspectRatio: `${width} / ${height}` }}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={t('today.route')}>
        <polyline points={routeThumbnail(route, width, height, 20) ?? ''} style={{ stroke: colour }} />
      </svg>
      {webgl && <div ref={box} className="rpmap" data-ready={map !== null && drawn === key} />}
    </div>
  );
}
