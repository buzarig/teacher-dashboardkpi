// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PatronymicHint } from '@/components/forms/patronymic-hint';
import type { StoredIdentityConfig } from '@/lib/domain/detect';
import { formatNumber } from '@/lib/format';
import { uk } from '@/messages/uk';

const actions = vi.hoisted(() => ({
  countFormSubmissionsAction: vi.fn(),
  updateIdentityFieldsAction: vi.fn(),
}));

vi.mock('@/app/(app)/forms/[formId]/actions', () => actions);

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast: toastMock }));

afterEach(() => {
  cleanup();
  for (const mock of [...Object.values(actions), ...Object.values(toastMock)]) mock.mockReset();
});

const FORM_ID = '7c9e6679-7425-40de-944b-e07fc1f09a01';
const QUESTION = 'По батькові';
const CONFIG: StoredIdentityConfig = {
  nameMode: 'split',
  fullNameQuestion: null,
  surnameQuestion: 'Прізвище',
  firstNameQuestion: "Ім'я",
  patronymicQuestion: null,
  groupQuestion: 'Група',
};

function renderHint() {
  const user = userEvent.setup();
  render(<PatronymicHint formId={FORM_ID} config={CONFIG} question={QUESTION} />);
  return user;
}

async function openConfirmation(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: uk.formSettings.patronymicHint.action }));
  return screen.findByRole('alertdialog');
}

describe('PatronymicHint', () => {
  it('names the unused question', () => {
    renderHint();
    expect(screen.getByText(uk.formSettings.patronymicHint.text(QUESTION))).toBeTruthy();
  });

  it('opens the confirmation with the number of Submissions of the Form', async () => {
    actions.countFormSubmissionsAction.mockResolvedValue({ ok: true, count: 7 });
    const user = renderHint();

    const dialog = await openConfirmation(user);
    expect(actions.countFormSubmissionsAction).toHaveBeenCalledWith(FORM_ID);
    expect(within(dialog).getByText(uk.formSettings.confirm.title)).toBeTruthy();
    expect(within(dialog).getByText(uk.formSettings.confirm.description(7, formatNumber(7)))).toBeTruthy();
  });

  it('changes nothing on Cancel', async () => {
    actions.countFormSubmissionsAction.mockResolvedValue({ ok: true, count: 7 });
    const user = renderHint();

    const dialog = await openConfirmation(user);
    await user.click(within(dialog).getByRole('button', { name: uk.common.cancel }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(actions.updateIdentityFieldsAction).not.toHaveBeenCalled();
  });

  it('assigns the question as the patronymic with the rest of the stored config on Confirm', async () => {
    actions.countFormSubmissionsAction.mockResolvedValue({ ok: true, count: 7 });
    actions.updateIdentityFieldsAction.mockResolvedValue({ ok: true });
    const user = renderHint();

    const dialog = await openConfirmation(user);
    await user.click(within(dialog).getByRole('button', { name: uk.formSettings.confirm.save }));
    expect(actions.updateIdentityFieldsAction).toHaveBeenCalledWith(FORM_ID, {
      ...CONFIG,
      patronymicQuestion: QUESTION,
    });
    expect(toastMock.success).toHaveBeenCalledWith(uk.common.saved);
  });
});
