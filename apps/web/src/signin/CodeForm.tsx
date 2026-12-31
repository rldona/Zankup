import { useRef, useState, type ReactNode } from 'react';

import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';

/**
 * The 6-digit code, in one field so it can be typed, pasted or autofilled whole: complete, it submits
 * itself once. `onCode` returns an error message to show (the field is cleared for another try) or null
 * when the code was accepted. `before` goes above it in the form, and `missing` says what that still
 * needs: until then the code waits instead of submitting itself.
 */
export function CodeForm({
  label,
  submitLabel,
  onCode,
  before,
  missing,
}: {
  label?: string;
  submitLabel: string;
  onCode: (code: string) => Promise<string | null>;
  before?: ReactNode;
  missing?: string;
}) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const submitted = useRef('');

  const verify = async (whole: string) => {
    if (missing) return setError(missing);
    if (whole.length < 6) return setError(t('signIn.error.incomplete'));
    if (submitted.current === whole) return; // auto-submit fires once per complete code
    submitted.current = whole;
    setError('');
    setBusy(true);
    const problem = await onCode(whole);
    setBusy(false);
    if (problem) {
      setError(problem);
      setCode('');
      submitted.current = '';
      field.current?.focus();
    }
  };

  return (
    <>
      <ErrorBox message={error} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void verify(code);
        }}
        noValidate
      >
        {before}
        <label className="fld">
          {label ?? t('access.code')}
          <input
            ref={field}
            className="sixdigits"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="000000"
            autoFocus={!before}
            value={code}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
              setCode(digits);
              if (digits.length === 6 && !missing) void verify(digits);
            }}
          />
        </label>
        <button className="primary block" type="submit" disabled={busy}>
          {busy ? <span className="spin" aria-label={t('common.loading')} /> : submitLabel}
        </button>
      </form>
    </>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <div className={`lerr${message ? ' show' : ''}`} role="alert">
      {message && <MaterialIcon name="error" />}
      <span>{message}</span>
    </div>
  );
}
