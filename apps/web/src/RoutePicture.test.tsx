import { act, render, screen, waitFor } from '@testing-library/react';
import { themes } from '@zankup/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RoutePicture } from './detail/RoutePicture';

const webgl = vi.hoisted(() => ({ on: true }));
const maps: FakeMap[] = [];

/** MapLibre without drawing: it remembers what it was asked and settles when told to. */
class FakeMap {
  handlers: [string, () => void][] = [];
  data: { geometry: { coordinates: number[][] } } | null = null;
  colour = '';
  removed = false;
  fitBounds = vi.fn();
  addSource = vi.fn();
  addLayer = vi.fn();
  constructor(readonly options: { interactive: boolean }) {
    maps.push(this);
  }
  on(event: string, handler: () => void) {
    this.handlers.push([event, handler]);
  }
  once(event: string, handler: () => void) {
    this.on(event, handler);
  }
  off(event: string, handler: () => void) {
    this.handlers = this.handlers.filter(([e, h]) => e !== event || h !== handler);
  }
  fire(event: string) {
    for (const [e, handler] of [...this.handlers]) if (e === event) handler();
  }
  getCanvas = () => document.createElement('canvas');
  getSource = () => ({ setData: (data: FakeMap['data']) => (this.data = data) });
  setPaintProperty(_layer: string, _name: string, value: string) {
    this.colour = value;
  }
  remove() {
    this.removed = true;
  }
}

vi.mock('./detail/maplibre', () => ({
  hasWebGL: () => webgl.on,
  loadMapLibre: () => Promise.resolve({ Map: FakeMap }),
}));

const RUN = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
const RIDE = '_ibE_seK_seK_seK';
let show: (visible: boolean) => void = () => undefined;

beforeEach(() => {
  maps.length = 0;
  webgl.on = true;
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(seen: (entries: { isIntersecting: boolean }[]) => void) {
        show = (isIntersecting) => seen([{ isIntersecting }]);
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const picture = (route: string, sport: 'run' | 'ride') => (
  <RoutePicture route={route} sport={sport} width={400} height={260} />
);
const ready = (box: HTMLElement) => box.querySelector('.rpmap')?.getAttribute('data-ready');

describe('RoutePicture', () => {
  it('shows the shape, then the map, and keeps one map for the next route', async () => {
    const { container, rerender, unmount } = render(picture(RUN, 'run'));
    expect(screen.getByRole('img', { name: 'Route of the activity' })).toBeInTheDocument();
    act(() => show(false));
    expect(maps).toHaveLength(0);

    act(() => show(true));
    await waitFor(() => expect(maps).toHaveLength(1));
    const map = maps[0] as FakeMap;
    expect(map.options.interactive).toBe(false);
    act(() => map.fire('load'));
    await waitFor(() => expect(map.data?.geometry.coordinates).toHaveLength(3));
    expect(ready(container)).toBe('false');
    act(() => map.fire('idle'));
    expect(ready(container)).toBe('true');
    // GeoJSON wants the longitude first.
    expect(map.data?.geometry.coordinates[0]).toEqual([-120.2, 38.5]);
    expect(map.colour).toBe(themes.light.run);

    // Another route: its shape until the same map has it.
    rerender(picture(RIDE, 'ride'));
    expect(ready(container)).toBe('false');
    await waitFor(() => expect(map.colour).toBe(themes.light.ride));
    act(() => map.fire('idle'));
    expect(ready(container)).toBe('true');
    expect(maps).toHaveLength(1);

    unmount();
    expect(map.removed).toBe(true);
  });

  it('keeps the shape without WebGL', () => {
    webgl.on = false;
    const { container } = render(picture(RUN, 'run'));
    expect(screen.getByRole('img', { name: 'Route of the activity' })).toBeInTheDocument();
    expect(container.querySelector('.rpmap')).toBeNull();
  });
});
