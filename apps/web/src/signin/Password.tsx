import { passwordStrength } from '@zankup/core';
import { useId, useState } from 'react';

import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';

/** A password, which can be shown while it is typed. */
export function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  autoFocus,
  describedBy,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
  autoFocus?: boolean;
  describedBy?: string;
}) {
  const id = useId();
  const [show, setShow] = useState(false);
  return (
    <div className="fld">
      <label htmlFor={id}>{label}</label>
      <span className="pw">
        <input
          id={id}
          type={show ? 'text' : 'password'}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          aria-describedby={describedBy}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          aria-label={show ? t('signIn.hidePassword') : t('signIn.showPassword')}
          aria-pressed={show}
          onClick={() => setShow((v) => !v)}
        >
          <MaterialIcon name={show ? 'visibility_off' : 'visibility'} />
        </button>
      </span>
    </div>
  );
}

const STRENGTH = {
  1: 'setup.strength.weak',
  2: 'setup.strength.fair',
  3: 'setup.strength.good',
  4: 'setup.strength.strong',
} as const;

/** What a new password needs, and then how strong it is. */
function rating(value: string, strength: number): string {
  if (!value) return t('access.passwordHelp');
  if (value.length < 12) return t('access.passwordShort');
  return t(STRENGTH[strength as 1 | 2 | 3 | 4]);
}

/** A new password, with how strong it is. */
export function NewPassword({
  label = t('signIn.password'),
  value,
  onChange,
  autoFocus,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
}) {
  const id = useId();
  const strength = value ? Math.max(1, passwordStrength(value)) : 0;
  return (
    <div className="newpw">
      <PasswordField
        label={label}
        value={value}
        onChange={onChange}
        autoComplete="new-password"
        autoFocus={autoFocus}
        describedBy={id}
      />
      <span className={`meter s${strength}`} aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      <small className="help" id={id} aria-live="polite">
        {rating(value, strength)}
      </small>
    </div>
  );
}
