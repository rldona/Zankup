import type { ImportOut } from '@zankup/core';

import { locale, t } from '../i18n';
import { ImportRow } from '../routes/Library';
import { importing, megabytes, useImports } from './data';

/** The problems shown at once; the rest open below. */
const SHOWN = 5;

const PARTS = ['created', 'merged', 'skipped', 'failed'] as const;

/** How the last import goes or ended, what became of its files, and the ones before it. */
export function LastImport() {
  const imports = useImports();
  if (!imports.data) return null;
  const [last, ...before] = imports.data;
  if (!last)
    return (
      <section className="col">
        <h2>{t('import.history')}</h2>
        <p className="soft">{t('import.none')}</p>
      </section>
    );
  const parts = PARTS.map((part) => ({ part, count: last[part] }));
  return (
    <section className="col lastimport">
      <h2>{title(last)}</h2>
      <p className="soft">
        {[
          last.kind && t(`import.kind.${last.kind as 'strava' | 'archive' | 'file'}`),
          new Date(last.created_at).toLocaleDateString(locale, { dateStyle: 'medium' }),
          last.filename,
          megabytes(last.size),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {last.status === 'uploading' && <p>{t('import.uploadAgain')}</p>}
      {importing(last) && last.total > 0 && (
        <div role="status">
          <progress max={last.total} value={last.processed} aria-label={last.filename} />
          <p className="soft">{t('import.processed', { processed: last.processed, total: last.total })}</p>
        </div>
      )}
      {last.error && (
        <p className="warn" role="alert">
          {last.error}
        </p>
      )}
      {parts.some((p) => p.count > 0) && (
        <>
          <div className="importbar" aria-hidden="true">
            {parts
              .filter((p) => p.count > 0)
              .map((p) => (
                <i key={p.part} className={p.part} style={{ flexGrow: p.count }} />
              ))}
          </div>
          <ul className="importkey">
            {parts
              .filter((p) => p.count > 0 || p.part === 'created')
              .map((p) => (
                <li key={p.part}>
                  <i className={p.part} aria-hidden="true" />
                  <span>
                    <b>
                      {p.count.toLocaleString(locale, { useGrouping: 'always' } as Intl.NumberFormatOptions)}
                    </b>{' '}
                    {t(`import.part.${p.part}`, { count: p.count })}
                  </span>
                </li>
              ))}
          </ul>
        </>
      )}
      {last.photos > 0 && <p>{t('import.photosToo', { count: last.photos })}</p>}
      {last.errors.length > 0 && (
        <div className="importfailed">
          <h3>{t('import.problems', { count: last.failed })}</h3>
          <Problems items={last.errors.slice(0, SHOWN)} />
          {last.errors.length > SHOWN && (
            <details>
              <summary>{t('import.moreProblems', { count: last.errors.length - SHOWN })}</summary>
              <Problems items={last.errors.slice(SHOWN)} />
            </details>
          )}
        </div>
      )}
      {before.length > 0 && (
        <details className="importbefore">
          <summary>{t('import.before', { count: before.length })}</summary>
          <ul className="rows imports">
            {before.map((i) => (
              <ImportRow key={i.id} item={i} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function title(last: ImportOut): string {
  if (last.status === 'error') return t('import.lastFailed');
  if (last.status === 'uploading') return t('import.lastUploading');
  if (last.status !== 'done') return t('import.lastRunning');
  return t('import.last', { count: last.created });
}

function Problems({ items }: { items: ImportOut['errors'] }) {
  return (
    <ul>
      {items.map((e, n) => (
        <li key={n}>
          <span>{e.file}</span>
          <span className="soft">{e.error}</span>
        </li>
      ))}
    </ul>
  );
}
