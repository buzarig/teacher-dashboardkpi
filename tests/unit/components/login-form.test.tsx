// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LoginState } from '@/app/login/actions';
import { LoginForm } from '@/components/login-form';
import { uk } from '@/messages/uk';

const loginMock = vi.hoisted(() => vi.fn());

vi.mock('@/app/login/actions', () => ({ login: loginMock }));

afterEach(() => {
  cleanup();
  loginMock.mockReset();
});

async function submitWith(state: LoginState): Promise<void> {
  loginMock.mockResolvedValueOnce(state);
  const user = userEvent.setup();
  render(<LoginForm />);
  await user.type(screen.getByLabelText(uk.auth.password), 'some-password');
  await user.click(screen.getByRole('button', { name: uk.auth.submit }));
}

describe('LoginForm', () => {
  it('renders the password label and the submit button from the dictionary', () => {
    render(<LoginForm />);
    const input = screen.getByLabelText(uk.auth.password);
    expect(input.getAttribute('type')).toBe('password');
    expect(input.getAttribute('name')).toBe('password');
    expect(screen.getByRole('button', { name: uk.auth.submit })).toBeTruthy();
  });

  it('has an aria-live error area that is empty before a submit', () => {
    const { container } = render(<LoginForm />);
    const area = container.querySelector('[aria-live="polite"]');
    expect(area).not.toBeNull();
    expect(area?.textContent).toBe('');
  });

  it('passes the typed password to the login action', async () => {
    await submitWith({ ok: false, code: 'wrongPassword' });
    await screen.findByText(uk.auth.wrongPassword);
    const formData = loginMock.mock.calls[0]?.[1] as FormData;
    expect(formData.get('password')).toBe('some-password');
  });

  it('shows the wrong-password message', async () => {
    await submitWith({ ok: false, code: 'wrongPassword' });
    const message = await screen.findByText(uk.auth.wrongPassword);
    expect(message.getAttribute('aria-live')).toBe('polite');
  });

  it('shows the not-configured message', async () => {
    await submitWith({ ok: false, code: 'notConfigured' });
    expect(await screen.findByText(uk.auth.notConfigured)).toBeTruthy();
  });

  it('shows the generic error message', async () => {
    await submitWith({ ok: false, code: 'generic' });
    expect(await screen.findByText(uk.errors.generic)).toBeTruthy();
  });

  it.each([
    [1, 'Вхід тимчасово заблоковано. Спробуйте через 1 хвилину.'],
    [3, 'Вхід тимчасово заблоковано. Спробуйте через 3 хвилини.'],
    [15, 'Вхід тимчасово заблоковано. Спробуйте через 15 хвилин.'],
  ])('shows the blocked message with full words for %i minutes', async (minutes, text) => {
    await submitWith({ ok: false, code: 'blocked', minutes });
    expect(uk.auth.blocked(minutes)).toBe(text);
    expect(await screen.findByText(text)).toBeTruthy();
  });
});
