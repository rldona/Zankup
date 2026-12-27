import { formatBytes, storageQuery } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';

import { api } from '../api';
import { locale, t } from '../i18n';
import { useIsAdmin } from '../settings';
import { CardTitle } from '../ui';

const size = (bytes: number) => formatBytes(bytes, locale);

/** How much room each person's data takes (OS-811), for the instance's admin only. */
export function Storage() {
  const { data } = useQuery({ ...storageQuery(api), enabled: useIsAdmin() });
  if (!data) return null;
  return (
    <section className="panel" aria-labelledby="storage">
      <CardTitle id="storage">{t('storage.title')}</CardTitle>
      <p className="note">{t('storage.help')}</p>
      <ul className="storage">
        {data.people.map((p) => (
          <li key={p.user_id}>
            <span>
              <b>{p.display_name ?? p.email}</b>
              {p.display_name && <small>{p.email}</small>}
              <small>{t('storage.count', { count: p.activities.toLocaleString(locale) })}</small>
              <small>
                {t('storage.detail', {
                  files: size(p.originals),
                  photos: size(p.photos),
                  series: size(p.series),
                })}
              </small>
              {p.temporary > 0 && <small>{t('storage.temporary', { size: size(p.temporary) })}</small>}
            </span>
            <b className="num">{size(p.total)}</b>
          </li>
        ))}
      </ul>
      <p className="note">
        {t('storage.database', { size: size(data.database) })}
        <br />
        {t('storage.disk', { free: size(data.disk_free), total: size(data.disk_total) })}
      </p>
    </section>
  );
}
