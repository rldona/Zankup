import { t } from '../i18n';
import { PUSH_KINDS, usePush, usePushKinds } from '../notices/usePush';

/** Push notifications (OS-401, OS-402): this browser on or off, which kinds, and a test. */
export function Notifications() {
  const { state, toggle, test } = usePush();
  const { prefs, set } = usePushKinds();
  return (
    <section className="panel">
      <p className="note">{t('notifications.help')}</p>
      {state === 'unsupported' && <p className="note">{t('notifications.unsupported')}</p>}
      {state === 'denied' && (
        <p className="alert" role="status">
          {t('notifications.denied')}
        </p>
      )}
      {state && state !== 'unsupported' && state !== 'denied' && (
        <div className="actions">
          <button
            type="button"
            className={state === 'on' ? undefined : 'primary'}
            onClick={() => toggle.mutate()}
            disabled={toggle.isPending}
          >
            {state === 'on' ? t('notifications.off') : t('notifications.on')}
          </button>
          {state === 'on' && (
            <button type="button" onClick={() => test.mutate()} disabled={test.isPending}>
              {t('notifications.test')}
            </button>
          )}
          {test.isSuccess && <span className="note">{t('notifications.sent')}</span>}
          {(toggle.isError || test.isError) && (
            <span className="note" role="alert">
              {t('common.error')}
            </span>
          )}
        </div>
      )}
      {prefs && (
        <fieldset className="checks">
          <legend>{t('notifications.which')}</legend>
          {PUSH_KINDS.map((kind) => (
            <label key={kind} className="check">
              <input type="checkbox" checked={prefs[kind]} onChange={(e) => set(kind, e.target.checked)} />
              {t(`notifications.kind.${kind}`)}
            </label>
          ))}
        </fieldset>
      )}
    </section>
  );
}
