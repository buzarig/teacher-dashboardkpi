// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SyncErrorPanel } from '@/components/forms/sync-error-panel';
import { formatDateTime } from '@/lib/format';
import { uk } from '@/messages/uk';

afterEach(cleanup);

const OCCURRED_AT = new Date('2026-11-28T12:10:00Z');

describe('SyncErrorPanel', () => {
  it('explains that the Google account must be able to edit the Form for cannot_open_form', () => {
    const { container } = render(
      <SyncErrorPanel
        error={{
          kind: 'cannot_open_form',
          message: 'Exception: You do not have permission to access the requested document.',
          occurredAt: OCCURRED_AT,
        }}
      />,
    );
    expect(screen.getByText(uk.forms.syncErrors.cannotOpenForm)).toBeTruthy();
    expect(screen.queryByText(uk.forms.syncErrors.general)).toBeNull();
    expect(screen.getByText(uk.forms.syncErrors.title, { exact: false })).toBeTruthy();

    const time = container.querySelector('time');
    expect(time?.getAttribute('dateTime')).toBe(OCCURRED_AT.toISOString());
    expect(time?.textContent).toBe(formatDateTime(OCCURRED_AT));

    const icon = container.querySelector('svg');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
  });

  it.each(['read_failed', 'post_failed', 'other'] as const)(
    'shows the general text and the technical message in a monospace font for %s',
    (kind) => {
      render(
        <SyncErrorPanel error={{ kind, message: 'TypeError: boom at line 42', occurredAt: OCCURRED_AT }} />,
      );
      expect(screen.getByText(uk.forms.syncErrors.general)).toBeTruthy();
      expect(screen.queryByText(uk.forms.syncErrors.cannotOpenForm)).toBeNull();
      expect(screen.getByText(uk.forms.syncErrors.technicalDetails, { exact: false })).toBeTruthy();
      const technical = screen.getByText('TypeError: boom at line 42');
      expect(technical.className).toContain('font-mono');
    },
  );
});
