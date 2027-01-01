import type { ReactNode } from 'react';

import { Wordmark } from '../Wordmark';
import './empty.css';

/** An empty or failed screen outside the app's frame: only the wordmark above it. */
export const Lone = ({ children }: { children: ReactNode }) => (
  <main className="todaypage lonepage">
    <header className="wrap">
      <Wordmark height="1rem" />
    </header>
    {children}
  </main>
);
