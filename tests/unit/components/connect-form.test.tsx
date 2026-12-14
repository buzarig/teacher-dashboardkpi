// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConnectFormActionResult } from '@/app/(app)/forms/actions';
import { ConnectForm } from '@/components/forms/connect-form';
import { uk } from '@/messages/uk';

const connectMock = vi.hoisted(() => vi.fn());

vi.mock('@/app/(app)/forms/actions', () => ({ connectFormAction: connectMock }));

afterEach(() => {
  cleanup();
  connectMock.mockReset();
});

const EDITOR_LINK = 'https://docs.google.com/forms/d/1FAIpQLSexampleFormId1234567/edit';

async function submitWith(result: ConnectFormActionResult, link = EDITOR_LINK): Promise<void> {
  connectMock.mockResolvedValueOnce(result);
  const user = userEvent.setup();
  render(<ConnectForm />);
  await user.type(screen.getByLabelText(uk.forms.connect.label), link);
  await user.click(screen.getByRole('button', { name: uk.forms.connect.submit }));
}

describe('ConnectForm', () => {
  it('has a visible label, the connect button and the delays help text', () => {
    render(<ConnectForm />);
    const input = screen.getByLabelText(uk.forms.connect.label);
    expect(input.getAttribute('name')).toBe('link');
    expect(screen.getByRole('button', { name: uk.forms.connect.submit })).toBeTruthy();
    expect(screen.getByText(uk.forms.delays)).toBeTruthy();
    expect(screen.queryByText(uk.forms.connectedNotice)).toBeNull();
  });

  it('passes the pasted link to the connect action', async () => {
    await submitWith({ ok: true, reconnected: false });
    await screen.findByText(uk.forms.connectedNotice);
    const formData = connectMock.mock.calls[0]?.[0] as FormData;
    expect(formData.get('link')).toBe(EDITOR_LINK);
  });

  it.each([
    ['responderLink', uk.forms.errors.responderLink],
    ['notFormLink', uk.forms.errors.notFormLink],
    ['alreadyConnected', uk.forms.alreadyConnected],
    ['generic', uk.errors.generic],
  ] as const)('shows the dictionary message for %s and keeps the link', async (code, text) => {
    await submitWith({ ok: false, code });
    const message = await screen.findByText(text);
    expect(message.getAttribute('aria-live')).toBe('polite');
    expect((screen.getByLabelText(uk.forms.connect.label) as HTMLInputElement).value).toBe(EDITOR_LINK);
    expect(screen.queryByText(uk.forms.connectedNotice)).toBeNull();
  });

  it('shows the connected notice as an inline alert after a connect', async () => {
    await submitWith({ ok: true, reconnected: false });
    const notice = await screen.findByText(uk.forms.connectedNotice);
    expect(notice.closest('[role="alert"]')).not.toBeNull();
  });

  it('shows the connected notice after a reconnect', async () => {
    await submitWith({ ok: true, reconnected: true });
    expect(await screen.findByText(uk.forms.connectedNotice)).toBeTruthy();
  });
});
