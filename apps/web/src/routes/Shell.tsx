import {
  aiStatusQuery,
  isoDay,
  MATERIAL_ICONS,
  meQuery,
  type MaterialIcon as MaterialIconName,
  type MessageKey,
  type SyncRun,
} from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { Link, Outlet, useLocation, useNavigationType } from 'react-router';

import { api } from '../api';
import { Offline } from '../empty/Offline';
import { LatestActivity } from '../LatestActivity';
import { MaterialIcon } from '../MaterialIcon';
import { locale, t } from '../i18n';
import { initials } from '../initials';
import { keyRejected, useSync } from '../sync';
import { SyncNow } from '../syncSheet';
import { useOnline } from '../offline';
import { SyncProgress } from '../SyncProgress';
import { useServerLanguage, useServerTheme } from '../theme';
import { Wordmark } from '../Wordmark';

type Item = { to: string; icon: MaterialIconName; label: MessageKey };

/**
 * The sections, in the header from 600 px and in the tab bar below it. You is the avatar in the header,
 * and the training calendar is the other view of Activities.
 */
const SECTIONS: Item[] = [
  { to: '/', icon: 'home', label: 'nav.today' },
  { to: '/activities', icon: 'cards_stack', label: 'nav.feed' },
  { to: '/progress', icon: 'show_chart', label: 'nav.form' },
  { to: '/health', icon: 'favorite', label: 'nav.health' },
];

/** The header's icons at every size: the Coach (when it is on) and the notifications. */
const SHORTCUTS: (Item & { owns: RegExp })[] = [
  { to: '/coach', icon: 'wand_stars', label: 'nav.coach', owns: /^\/coach(\/|$)/ },
  { to: '/notifications', icon: 'notifications', label: 'home.notifications', owns: /^\/notifications$/ },
];

/** Where each section's screens live, so it stays marked on them (an activity under Activities…). */
const OWNS: Record<string, RegExp> = {
  '/': /^\/$/,
  '/activities': /^\/(activities|search|sync|stats\/calendar|routes|segments)(\/|$)/,
  '/health': /^\/health(\/|$)/,
  '/progress': /^\/(progress|goals)(\/|$)/,
};
/** What hangs from the avatar: You, and what is opened from it. */
const ACCOUNT = /^\/(profile|stats(?!\/calendar)|estimates|gear|settings|review)(\/|$)/;

/** Screens pushed over a section, as the app's: on a phone they have neither the header nor the tab bar. */
const PUSHED = /^\/activities\/\d+/;

const sectionOf = (pathname: string) => SECTIONS.find((s) => OWNS[s.to]?.test(pathname));
const shortcutOf = (pathname: string) => SHORTCUTS.find((s) => s.owns.test(pathname));

/** An icon, filled while it is the current one, as on the app. */
function NavIcon({ icon, on }: { icon: MaterialIconName; on: boolean }) {
  const filled = `${icon}-fill`;
  return <MaterialIcon name={on && filled in MATERIAL_ICONS ? (filled as MaterialIconName) : icon} />;
}

/** A section: its name in the header, its icon over the name in the tab bar, or the icon alone. */
function NavLink({
  item,
  current,
  show,
}: {
  item: Item;
  current: string | undefined;
  show: 'name' | 'both' | 'icon';
}) {
  const on = item.to === current;
  const bare = show === 'icon';
  return (
    <Link
      to={item.to}
      className={on ? 'on' : undefined}
      aria-current={on ? 'page' : undefined}
      aria-label={bare ? t(item.label) : undefined}
      title={bare ? t(item.label) : undefined}
    >
      {show !== 'name' && <NavIcon icon={item.icon} on={on} />}
      {!bare && <span>{t(item.label)}</span>}
    </Link>
  );
}

/**
 * When Garmin last synced, leading to its runs, or to a new key when it refuses the one there is; nothing
 * until it has synced once.
 */
function SyncStatus({ runs, offline }: { runs: SyncRun[]; offline: boolean }) {
  if (offline)
    return (
      <span className="syncstatus">
        <MaterialIcon name="cloud_off" />
        {t('nav.offline')}
      </span>
    );
  const run = runs.find((r) => r.trigger !== 'import');
  if (!run) return null;
  if (keyRejected(runs))
    return (
      <Link to="/garmin-key" className="syncstatus stopped">
        <MaterialIcon name="cloud_off" />
        {t('nav.garminStopped')}
      </Link>
    );
  const at = new Date(run.finished_at ?? run.started_at);
  const text =
    run.status === 'error'
      ? t('nav.syncFailed')
      : run.status !== 'success'
        ? t('nav.syncing')
        : isoDay(at) === isoDay(new Date())
          ? t('nav.synced', { time: at.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) })
          : t('nav.syncedOn', { date: at.toLocaleDateString(locale, { day: 'numeric', month: 'short' }) });
  return (
    <Link to="/sync" className="syncstatus">
      <MaterialIcon name="cloud_sync" />
      {text}
    </Link>
  );
}

/** You: the person's photo, or their initials. */
function Avatar({ on }: { on: boolean }) {
  const me = useQuery(meQuery(api));
  return (
    <Link
      to="/profile"
      className="me"
      aria-label={t('nav.account')}
      title={t('nav.you')}
      aria-current={on ? 'page' : undefined}
    >
      {me.data?.avatar_url ? (
        <img src={me.data.avatar_url} alt="" referrerPolicy="no-referrer" />
      ) : me.data ? (
        <span aria-hidden="true">{initials(me.data)}</span>
      ) : (
        <MaterialIcon name="person" />
      )}
    </Link>
  );
}

/**
 * Where each screen leads back to, above its title, and where that link shows: the screen it was
 * opened from (Activities for the routes and segments; Stats for its heatmap and reviews; Settings for its
 * sections; You for Stats, Estimates and Gear). `show` keeps it to the sizes where nothing else on
 * screen leads back: below 1024 px for Settings, whose list sits beside its sections from there. An activity has its own way back, in the feed.
 */
const PARENTS: {
  match: RegExp;
  to: string;
  label: MessageKey;
  show?: 'compact';
}[] = [
  { match: /^\/(search|sync|routes.*|segments.*)$/, to: '/activities', label: 'nav.feed' },
  { match: /^\/(progress\/.|goals$)/, to: '/progress', label: 'nav.form' },
  { match: /^\/settings\/import$/, to: '/settings', label: 'nav.settings' },
  { match: /^\/settings\/./, to: '/settings', label: 'nav.settings', show: 'compact' },
  { match: /^\/(stats\/(?!calendar)|review\/)/, to: '/stats', label: 'nav.stats' },
  { match: /^\/(stats|estimates|gear|settings)$/, to: '/profile', label: 'nav.you' },
  { match: /^\/health\/weight$/, to: '/health', label: 'nav.health' },
];

function Back({ pathname }: { pathname: string }) {
  const parent = PARENTS.find((p) => p.match.test(pathname));
  if (!parent) return null;
  return (
    <div className={`crumbrow show-${parent.show ?? 'always'}`}>
      <Link to={parent.to} className="crumb">
        <MaterialIcon name="chevron_left" />
        {t(parent.label)}
      </Link>
    </div>
  );
}

/** Android's press ripple on a card that opens something (`.tap`): a circle from the pointer that grows until it covers it. */
function ripple(event: PointerEvent<HTMLElement>) {
  if (event.button !== 0) return;
  const card = (event.target as HTMLElement).closest<HTMLElement>('.tap');
  if (!card || !event.currentTarget.contains(card)) return;
  const box = card.getBoundingClientRect();
  const x = event.clientX - box.left;
  const y = event.clientY - box.top;
  const size = 2 * Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y));
  const wave = document.createElement('span');
  wave.className = 'ripple';
  wave.setAttribute('aria-hidden', 'true');
  Object.assign(wave.style, { left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size}px` });
  wave.addEventListener('animationend', () => wave.remove());
  card.append(wave);
}

/** The parts of the page that scroll: the column, the Activities list and an open activity. */
const SCROLLERS = ['', '.feedcol', '.detailcol'] as const;
type Positions = Partial<Record<(typeof SCROLLERS)[number], number>>;
/** Where each visited screen was left, by its history entry, so going back returns there. */
const left = new Map<string, Positions>();

function scrollerOf(main: HTMLElement, name: (typeof SCROLLERS)[number]) {
  return name ? main.querySelector<HTMLElement>(name) : main;
}

/**
 * A new screen opens at its top; going back to a screen, by the browser's back or by a back link to
 * the screen just left, returns to where it was left, so leaving a list for one of its cards and
 * coming back keeps the place. A screen still drawing its figures is not tall enough at once: the
 * place is tried again each frame for a moment, until it is reached or the person scrolls.
 */
function useScrollMemory(main: RefObject<HTMLElement | null>) {
  const location = useLocation();
  const type = useNavigationType();
  const { key } = location;
  const path = location.pathname + location.search;
  const here = useRef({ key, path });
  const before = useRef<{ key: string; path: string } | null>(null);

  useEffect(() => {
    const column = main.current;
    if (!column) return;
    const save = (event: Event) => {
      const target = event.target as HTMLElement;
      const name = SCROLLERS.find((n) => (n ? target.matches?.(n) : target === column));
      if (name === undefined) return;
      const at = here.current.key;
      left.set(at, { ...left.get(at), [name]: target.scrollTop });
    };
    column.addEventListener('scroll', save, { capture: true, passive: true });
    // A click can navigate before the browser has dispatched the scroll that set the place (a programmatic
    // click in the tests, a very fast tap): save every scroller before the route changes.
    const remember = () => {
      for (const name of SCROLLERS) {
        const box = scrollerOf(column, name);
        if (box) left.set(here.current.key, { ...left.get(here.current.key), [name]: box.scrollTop });
      }
    };
    document.addEventListener('click', remember, true);
    return () => {
      column.removeEventListener('scroll', save, { capture: true });
      document.removeEventListener('click', remember, true);
    };
  }, [main]);

  useLayoutEffect(() => {
    if (here.current.key === key) return;
    const back = type === 'POP' ? key : before.current?.path === path ? before.current.key : null;
    const saved = back ? left.get(back) : undefined;
    before.current = here.current;
    here.current = { key, path };
    const column = main.current;
    if (!column) return;
    const place = () => {
      let reached = true;
      for (const name of SCROLLERS) {
        const box = scrollerOf(column, name);
        // A new screen at its top; the Activities list keeps its own place while a card is open.
        if (!box || (!saved && name === '.feedcol')) continue;
        const top = saved?.[name] ?? 0;
        box.scrollTop = top;
        if (Math.abs(box.scrollTop - top) > 1) reached = false;
      }
      if (saved) left.set(key, saved);
      return reached;
    };
    if (place() || !saved) return;
    const until = performance.now() + 1500;
    let frame = requestAnimationFrame(function again() {
      if (!place() && performance.now() < until) frame = requestAnimationFrame(again);
    });
    const stop = () => cancelAnimationFrame(frame);
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    events.forEach((e) => column.addEventListener(e, stop, { passive: true, once: true }));
    return () => {
      stop();
      events.forEach((e) => column.removeEventListener(e, stop));
    };
  }, [key, path, type, main]);
}

/**
 * The signed-in frame (OS-202): a header at every size with the wordmark, the Coach, the notifications
 * and You; from 600 px it also names the sections, which a phone has in a tab bar at the bottom.
 * Safe areas respected.
 */
export function Shell() {
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  useScrollMemory(main);
  useServerTheme();
  useServerLanguage();
  const online = useOnline();
  // The server can answer while the browser thinks there is no connection: trying again finds out.
  const [reached, setReached] = useState(false);
  if (online && reached) setReached(false);
  const offline = !online && !reached;
  const sync = useSync();
  const ai = useQuery({ ...aiStatusQuery(api), retry: false });
  const coach = !!(ai.data?.available && ai.data.enabled);
  const [sheet, setSheet] = useState(false);
  const syncNow = () => {
    setSheet(true);
    if (!sync.running) sync.start.mutate(false);
  };
  const shortcut = shortcutOf(pathname)?.to;
  const section = sectionOf(pathname)?.to;

  return (
    <SyncNow.Provider value={{ start: syncNow, running: sync.running }}>
      <div className={`app${PUSHED.test(pathname) ? ' pushed' : ''}`}>
        <header className="topbar">
          <Link to="/" className="brand" aria-label="Zankup">
            <Wordmark height="1rem" />
          </Link>
          <nav aria-label={t('nav.main')}>
            {SECTIONS.map((item) => (
              <NavLink key={item.to} item={item} current={section} show="name" />
            ))}
          </nav>
          <div className="topend">
            <SyncStatus runs={sync.runs} offline={offline} />
            {SHORTCUTS.filter((s) => coach || s.to !== '/coach').map((item) => (
              <NavLink key={item.to} item={item} current={shortcut} show="icon" />
            ))}
            <Avatar on={ACCOUNT.test(pathname)} />
          </div>
        </header>

        <LatestActivity />

        <main className="main" ref={main} onPointerDown={ripple}>
          {offline && <Offline onBack={() => setReached(true)} />}
          <Back pathname={pathname} />
          <Outlet />
        </main>

        {sheet && (sync.latest || sync.start.isError) && (
          <div className="sheet" role="dialog" aria-label={t('sync.title')}>
            {sync.start.isError ? (
              <p role="alert">{sync.start.error.message}</p>
            ) : (
              sync.latest && <SyncProgress run={sync.latest} />
            )}
            <div className="actions">
              <Link to="/sync" onClick={() => setSheet(false)}>
                {t('sync.recent')}
              </Link>
              <button type="button" onClick={() => setSheet(false)}>
                {t('sync.close')}
              </button>
            </div>
          </div>
        )}

        <nav className="tabbar" aria-label={t('nav.main')}>
          {SECTIONS.map((item) => (
            <NavLink key={item.to} item={item} current={section} show="both" />
          ))}
        </nav>
      </div>
    </SyncNow.Provider>
  );
}
