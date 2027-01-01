import type { ReactNode } from 'react';

import { t } from '../i18n';
import { Wordmark } from '../Wordmark';
import './access.css';
import { Stride } from './Stride';

/**
 * Every screen before the app (sign-in, sign-up, a forgotten password): the brand's panel and the form.
 * Opening an account has its own `claim`, and its stride is only part of the way (`done`, from 0 to 1).
 */
export function Frame({
  claim = t('access.claim'),
  done,
  children,
}: {
  claim?: string;
  done?: number;
  children: ReactNode;
}) {
  return (
    <div className="login">
      <header className="lart">
        <Wordmark height="1.5rem" />
        <Stride arches={5} done={done} />
        <p>{claim}</p>
      </header>
      <main className="lform">
        <div className="lcard">{children}</div>
      </main>
    </div>
  );
}
