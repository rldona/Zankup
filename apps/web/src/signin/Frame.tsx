import type { ReactNode } from 'react';

import { t } from '../i18n';
import { Wordmark } from '../Wordmark';
import './access.css';
import { Stride } from './Stride';

/** Every screen before the app (sign-in, sign-up, a forgotten password): the brand's panel and the form. */
export function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="login">
      <header className="lart">
        <Wordmark height="1.5rem" />
        <Stride arches={5} />
        <p>{t('access.claim')}</p>
      </header>
      <main className="lform">
        <div className="lcard">{children}</div>
      </main>
    </div>
  );
}
