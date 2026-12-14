// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SyncSetupPanel } from '@/components/forms/sync-setup-panel';
import { README_ANCHORS, readmeAnchorUrl } from '@/config';
import type { SyncSetupStatus } from '@/lib/services/forms';
import { uk } from '@/messages/uk';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const OK: SyncSetupStatus = { secret: 'ok', scriptOutdated: false };

describe('SyncSetupPanel', () => {
  it.each(['ok', 'missing', 'tooShort'] as const)('shows the status text for %s', (secret) => {
    render(<SyncSetupPanel status={{ secret, scriptOutdated: false }} />);
    expect(screen.getByText(uk.forms.syncSetup.secret[secret])).toBeTruthy();
    for (const other of (['ok', 'missing', 'tooShort'] as const).filter((s) => s !== secret)) {
      expect(screen.queryByText(uk.forms.syncSetup.secret[other])).toBeNull();
    }
  });

  it('asks to update the script only when it is outdated', () => {
    const { rerender } = render(<SyncSetupPanel status={OK} />);
    expect(screen.queryByText(uk.forms.syncSetup.scriptOutdated)).toBeNull();
    rerender(<SyncSetupPanel status={{ secret: 'ok', scriptOutdated: true }} />);
    expect(screen.getByText(uk.forms.syncSetup.scriptOutdated)).toBeTruthy();
  });

  it('links to the script installation guide', () => {
    render(<SyncSetupPanel status={OK} />);
    const link = screen.getByRole('link', { name: uk.forms.syncSetup.howToInstall });
    expect(link.getAttribute('href')).toBe(readmeAnchorUrl(README_ANCHORS.installScript));
  });

  it('generates the key in the browser, shows it read-only with the steps, and makes no request', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const user = userEvent.setup();
    render(<SyncSetupPanel status={{ secret: 'missing', scriptOutdated: false }} />);

    expect(screen.queryByLabelText(uk.forms.syncSetup.generatedLabel)).toBeNull();
    await user.click(screen.getByRole('button', { name: uk.forms.syncSetup.generate }));

    const field = screen.getByLabelText(uk.forms.syncSetup.generatedLabel) as HTMLInputElement;
    expect(field.readOnly).toBe(true);
    expect(field.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    for (const step of uk.forms.syncSetup.steps) expect(screen.getByText(step)).toBeTruthy();
    expect(screen.getByText(uk.forms.syncSetup.sameValue)).toBeTruthy();
    expect(screen.getByText(uk.forms.syncSetup.logoutNote)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: uk.forms.syncSetup.copy }));
    expect(await navigator.clipboard.readText()).toBe(field.value);
    expect(screen.getByRole('button', { name: uk.forms.syncSetup.copied })).toBeTruthy();

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
