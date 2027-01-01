import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { Broken } from './art';
import { EmptyBand } from './EmptyBand';

/** What was asked for did not come: it can be asked for again. */
export const Failed = ({ retry, busy }: { retry: () => void; busy: boolean }) => (
  <EmptyBand
    tall
    alert
    title={t('failed.title')}
    lead={t('failed.body')}
    art={<Broken />}
    actions={
      <button type="button" className="primary" onClick={retry} disabled={busy}>
        <MaterialIcon name="refresh" />
        {t('common.retry')}
      </button>
    }
  />
);
