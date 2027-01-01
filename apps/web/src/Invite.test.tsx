import { QueryClient } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from './App';
import { db } from './mocks/db';
import { invited } from './mocks/handlers/account';
import { server } from './mocks/node';
import { fail, route } from './mocks/route';
import { routes } from './router';

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<App router={router} queryClient={queryClient} />);
  return router;
}

const EMAIL = 'ana@example.com';

async function fillDetails(password = true, email = EMAIL) {
  await userEvent.type(await screen.findByLabelText('Your name'), 'Ana');
  await userEvent.type(screen.getByLabelText('E-mail'), email);
  if (password) await userEvent.type(screen.getByLabelText('Password'), 'a long and unique passphrase');
  await userEvent.click(screen.getByRole('checkbox'));
  await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
}

const emailCode = () => screen.findByLabelText(/^Code we sent to/);

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('opening an account with an invitation (OS-804)', () => {
  it('with a password: details, both codes, recovery codes, and on to the Welcome', async () => {
    const router = renderAt(`/invite#${invited()}`);
    await fillDetails();
    expect(await screen.findByLabelText('Code we sent to ana@example.com')).toBeInTheDocument();

    // The app's code waits for the e-mail's instead of being spent without it.
    await userEvent.type(screen.getByLabelText('Code from the app'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Turn on' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the 6 digits from the e-mail.');
    expect(screen.getByLabelText('Code from the app')).toHaveValue('123456');
    await userEvent.clear(screen.getByLabelText('Code from the app'));

    // A wrong code from the e-mail is told apart from the app's.
    await userEvent.type(await emailCode(), '000000');
    await userEvent.type(screen.getByLabelText('Code from the app'), '123456');
    expect(await screen.findByText('The code from the e-mail is not right.')).toBeInTheDocument();
    await userEvent.clear(await emailCode());
    await userEvent.type(await emailCode(), '123456');
    await userEvent.type(screen.getByLabelText('Code from the app'), '123456');

    expect(await screen.findByRole('heading', { name: /^Keep these \d+ codes$/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox'));
    expect(sessionStorage).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/welcome'));
    expect(await screen.findByRole('heading', { name: 'Tell us who trains' })).toBeInTheDocument();
  });

  it('with a passkey, made only once when a code is mistyped', async () => {
    const buffer = new Uint8Array([1, 2, 3]).buffer;
    const create = vi.fn().mockResolvedValue({
      id: 'x',
      rawId: buffer,
      type: 'public-key',
      response: { clientDataJSON: buffer, attestationObject: buffer },
    });
    vi.stubGlobal('PublicKeyCredential', vi.fn());
    Object.defineProperty(navigator, 'credentials', { value: { get: vi.fn(), create }, configurable: true });
    renderAt(`/invite#${invited()}`);
    expect(await screen.findByRole('radio', { name: /^Passkey/ })).toBeChecked(); // the quickest, first
    await fillDetails(false);
    await userEvent.type(await emailCode(), '000000');
    await userEvent.click(screen.getByRole('button', { name: 'Create passkey' }));
    expect(await screen.findByText('The code from the e-mail is not right.')).toBeInTheDocument();
    await userEvent.clear(await emailCode());
    await userEvent.type(await emailCode(), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Create passkey' }));
    expect(await screen.findByRole('heading', { name: 'Your account is ready' })).toBeInTheDocument();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('says so when the link does not work, or there is none', async () => {
    db.signedIn = false;
    renderAt('/invite#old');
    expect(await screen.findByText('This invitation does not work')).toBeInTheDocument();
  });

  it('asks to accept before going to Google, and explains why Google came back', async () => {
    const token = invited();
    sessionStorage.setItem('zankup.invitation', token); // kept from before going to Google
    renderAt('/invite?error=taken');
    expect(await screen.findByText(/already an account with that e-mail/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(await screen.findByText('Tick the box about your data to continue.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Your name')).not.toBeInTheDocument(); // Google says who it is
  });

  it('keeps the details when going back to change them', async () => {
    renderAt(`/invite#${invited()}`);
    await fillDetails();
    await userEvent.click(await screen.findByRole('button', { name: 'Change my details' }));
    expect(await screen.findByLabelText('Your name')).toHaveValue('Ana');
    expect(screen.getByLabelText('E-mail')).toHaveValue(EMAIL);
    expect(screen.getByLabelText('Password')).toHaveValue('');
  });

  it('tells when the address already has an account', async () => {
    const token = invited();
    renderAt(`/invite#${token}`);
    await fillDetails(true, db.user.email);
    expect(await screen.findByText(/already an account with that e-mail/)).toBeInTheDocument();
  });

  it('does not open an account over someone signed in', async () => {
    const token = invited();
    db.signedIn = true;
    renderAt(`/invite#${token}`);
    expect(await screen.findByText('You are already signed in')).toBeInTheDocument();
  });
});

describe("the admin's invitations (OS-804)", () => {
  it('makes a link, shown once, and withdraws it', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderAt('/settings/account');
    await userEvent.type(await screen.findByLabelText('Who is it for? (optional)'), 'Ana');
    await userEvent.click(screen.getByRole('button', { name: 'Create link' }));
    const link = await screen.findByLabelText<HTMLInputElement>('Invitation link');
    expect(link.value).toMatch(/\/invite#./);
    expect(await screen.findByText(/Valid until/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
    expect(await screen.findByText('No invitations yet.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Invitation link')).not.toBeInTheDocument();
  });

  it('explains why the only passkey cannot be removed', async () => {
    server.use(
      route('delete', '/api/auth/passkeys/{passkey_id}', () => fail(409, 'Set up another way to sign in')),
    );
    renderAt('/settings/account');
    const heading = await screen.findByRole('heading', { name: 'Passkeys' });
    const list = heading.parentElement?.querySelector('ul.rows');
    await waitFor(() => expect(list?.querySelector('button')).toBeTruthy());
    await userEvent.click(list?.querySelector('button') as HTMLButtonElement);
    expect(await screen.findByText(/This is your only way in/)).toBeInTheDocument();
  });
});
