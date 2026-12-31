import { type ReactNode } from 'react';

import { t } from '../i18n';
import { PUSH_KINDS, usePush, usePushKinds } from './usePush';

/** What to be told about: push in this browser, and which kinds. The same as in Settings. */
export function Choices() {
  const { state, toggle, test } = usePush();
  const { prefs, set, failed } = usePushKinds();
  const blocked = state === 'unsupported' || state === 'denied';
  return (
    <section className="col choices">
      <h2>{t('notices.choices')}</h2>
      <p className="soft">{t('notices.choicesNote')}</p>
      <div>
        <Switch
          on={state === 'on'}
          disabled={state === null || blocked || toggle.isPending}
          onFlip={() => toggle.mutate()}
        >
          {t('notices.here')}
        </Switch>
        {blocked && (
          <p className="soft" role="status">
            {t(state === 'denied' ? 'notifications.denied' : 'notifications.unsupported')}
          </p>
        )}
        {state === 'on' && (
          <p className="choicestest">
            <button type="button" onClick={() => test.mutate()} disabled={test.isPending}>
              {t('notifications.test')}
            </button>
            <span role="status">{test.isSuccess && t('notifications.sent')}</span>
          </p>
        )}
        {prefs &&
          PUSH_KINDS.map((kind) => (
            <Switch key={kind} on={prefs[kind]} onFlip={() => set(kind, !prefs[kind])}>
              {t(`notifications.kind.${kind}`)}
            </Switch>
          ))}
      </div>
      {(failed || toggle.isError || test.isError) && (
        <p className="warn" role="alert">
          {t('common.error')}
        </p>
      )}
    </section>
  );
}

function Switch({
  on,
  disabled,
  onFlip,
  children,
}: {
  on: boolean;
  disabled?: boolean;
  onFlip: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className="choice"
      disabled={disabled}
      onClick={onFlip}
    >
      <span>{children}</span>
      <i aria-hidden="true" />
    </button>
  );
}
