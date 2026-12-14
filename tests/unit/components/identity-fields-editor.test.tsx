// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { IdentityFieldsEditor, RematchBanner } from '@/components/forms/identity-fields-editor';
import type { IdentityConfig, StoredIdentityConfig } from '@/lib/domain/detect';
import { formatNumber } from '@/lib/format';
import { uk } from '@/messages/uk';

const actions = vi.hoisted(() => ({
  countFormSubmissionsAction: vi.fn(),
  updateIdentityFieldsAction: vi.fn(),
  resetIdentityFieldsAction: vi.fn(),
  rematchFormNowAction: vi.fn(),
}));

vi.mock('@/app/(app)/forms/[formId]/actions', () => actions);

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast: toastMock }));

beforeAll(() => {
  // Pointer capture and scrolling used by the select popup are missing in jsdom.
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => undefined;
  Element.prototype.scrollIntoView ??= () => undefined;
});

afterEach(() => {
  cleanup();
  for (const mock of [...Object.values(actions), ...Object.values(toastMock)]) mock.mockReset();
});

const FORM_ID = '7c9e6679-7425-40de-944b-e07fc1f09a01';
const OPTIONS = ['ПІБ', 'Група', 'Прізвище', "Ім'я", 'Коментар'];
const CONFIG: IdentityConfig = {
  nameMode: 'single',
  fullNameQuestion: 'ПІБ',
  surnameQuestion: null,
  firstNameQuestion: null,
  groupQuestion: 'Група',
};

function renderEditor(config: IdentityConfig = CONFIG) {
  const user = userEvent.setup();
  render(<IdentityFieldsEditor formId={FORM_ID} config={config} options={OPTIONS} />);
  return user;
}

async function choose(user: ReturnType<typeof userEvent.setup>, label: string, option: string): Promise<void> {
  await user.click(screen.getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('IdentityFieldsEditor', () => {
  it('shows the name mode, the selects with the stored questions and the «not set» option', async () => {
    const user = renderEditor();
    expect(screen.getByRole('radio', { name: uk.formSettings.nameMode.single }).getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(screen.getByRole('radio', { name: uk.formSettings.nameMode.split })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: uk.formSettings.fullNameQuestion }).textContent).toContain('ПІБ');
    expect(screen.getByRole('combobox', { name: uk.formSettings.groupQuestion }).textContent).toContain('Група');

    await user.click(screen.getByRole('combobox', { name: uk.formSettings.groupQuestion }));
    const listbox = await screen.findByRole('listbox');
    expect(within(listbox).getAllByRole('option').map((o) => o.textContent)).toEqual([
      uk.formSettings.unset,
      ...OPTIONS,
    ]);
  });

  it('shows the duplicate-role error when one question is chosen for two roles, and blocks save', async () => {
    const user = renderEditor();
    await choose(user, uk.formSettings.groupQuestion, 'ПІБ');

    expect(screen.getByText(uk.identity.errors.duplicateRole)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: uk.common.save }));
    expect(actions.countFormSubmissionsAction).not.toHaveBeenCalled();
    expect(actions.updateIdentityFieldsAction).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('shows splitIncomplete when only one of the two name questions is chosen, and blocks save', async () => {
    const user = renderEditor();
    await user.click(screen.getByRole('radio', { name: uk.formSettings.nameMode.split }));
    await choose(user, uk.formSettings.surnameQuestion, 'Прізвище');

    expect(screen.getByText(uk.identity.errors.splitIncomplete)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: uk.common.save }));
    expect(actions.countFormSubmissionsAction).not.toHaveBeenCalled();

    await choose(user, uk.formSettings.firstNameQuestion, "Ім'я");
    expect(screen.queryByText(uk.identity.errors.splitIncomplete)).toBeNull();
  });

  it('asks for confirmation with the number of Submissions, then saves and re-matches', async () => {
    actions.countFormSubmissionsAction.mockResolvedValue({ ok: true, count: 24 });
    actions.updateIdentityFieldsAction.mockResolvedValue({ ok: true });
    const user = renderEditor();
    await choose(user, uk.formSettings.groupQuestion, 'Коментар');
    await user.click(screen.getByRole('button', { name: uk.common.save }));

    const dialog = await screen.findByRole('alertdialog');
    const text = uk.formSettings.confirm.description(24, formatNumber(24));
    expect(text).toContain('24');
    expect(within(dialog).getByText(text)).toBeTruthy();
    expect(actions.updateIdentityFieldsAction).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: uk.formSettings.confirm.save }));
    expect(actions.countFormSubmissionsAction).toHaveBeenCalledWith(FORM_ID);
    expect(actions.updateIdentityFieldsAction).toHaveBeenCalledWith(FORM_ID, { ...CONFIG, groupQuestion: 'Коментар' });
    expect(toastMock.success).toHaveBeenCalledWith(uk.common.saved);
  });

  it('does not save when the confirmation is cancelled', async () => {
    actions.countFormSubmissionsAction.mockResolvedValue({ ok: true, count: 3 });
    const user = renderEditor();
    await user.click(screen.getByRole('button', { name: uk.common.save }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: uk.common.cancel }));
    expect(actions.updateIdentityFieldsAction).not.toHaveBeenCalled();
  });

  it('resets to auto-detection behind the same confirmation', async () => {
    actions.countFormSubmissionsAction.mockResolvedValue({ ok: true, count: 7 });
    actions.resetIdentityFieldsAction.mockResolvedValue({ ok: true });
    const user = renderEditor();
    await user.click(screen.getByRole('button', { name: uk.formSettings.reset }));

    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(uk.formSettings.confirm.description(7, formatNumber(7)))).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: uk.formSettings.confirm.reset }));
    expect(actions.resetIdentityFieldsAction).toHaveBeenCalledWith(FORM_ID);
    expect(actions.updateIdentityFieldsAction).not.toHaveBeenCalled();
  });

  it('shows a failed save inline and as a toast', async () => {
    actions.countFormSubmissionsAction.mockResolvedValue({ ok: true, count: 2 });
    actions.updateIdentityFieldsAction.mockResolvedValue({ ok: false, code: 'generic' });
    const user = renderEditor();
    await user.click(screen.getByRole('button', { name: uk.common.save }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: uk.formSettings.confirm.save }));

    expect(await screen.findByText(uk.errors.generic)).toBeTruthy();
    expect(toastMock.error).toHaveBeenCalledWith(uk.errors.generic);
    expect(toastMock.success).not.toHaveBeenCalled();
  });
});

describe('IdentityFieldsEditor: patronymic question', () => {
  const SPLIT_OPTIONS = ['Прізвище', "Ім'я", 'По батькові', 'Група', 'Коментар'];
  const SPLIT: StoredIdentityConfig = {
    nameMode: 'split',
    fullNameQuestion: null,
    surnameQuestion: 'Прізвище',
    firstNameQuestion: "Ім'я",
    patronymicQuestion: null,
    groupQuestion: 'Група',
  };
  const PATRONYMIC_LABEL = `${uk.formSettings.patronymicQuestion} ${uk.formSettings.optional}`;

  function renderSplit(config: StoredIdentityConfig = SPLIT) {
    const user = userEvent.setup();
    render(<IdentityFieldsEditor formId={FORM_ID} config={config} options={SPLIT_OPTIONS} />);
    return user;
  }

  it('shows the surname, first name and optional patronymic selects in split mode with the same options', async () => {
    const user = renderSplit({ ...SPLIT, patronymicQuestion: 'По батькові' });
    expect(screen.getByRole('combobox', { name: uk.formSettings.surnameQuestion }).textContent).toContain('Прізвище');
    expect(screen.getByRole('combobox', { name: uk.formSettings.firstNameQuestion }).textContent).toContain("Ім'я");
    const patronymic = screen.getByRole('combobox', { name: PATRONYMIC_LABEL });
    expect(patronymic.textContent).toContain('По батькові');

    await user.click(patronymic);
    const listbox = await screen.findByRole('listbox');
    expect(within(listbox).getAllByRole('option').map((o) => o.textContent)).toEqual([
      uk.formSettings.unset,
      ...SPLIT_OPTIONS,
    ]);
  });

  it('hides the patronymic select in single mode', async () => {
    const user = renderSplit({ ...SPLIT, patronymicQuestion: 'По батькові' });
    await user.click(screen.getByRole('radio', { name: uk.formSettings.nameMode.single }));
    expect(screen.queryByRole('combobox', { name: PATRONYMIC_LABEL })).toBeNull();
    expect(screen.getByRole('combobox', { name: uk.formSettings.fullNameQuestion })).toBeTruthy();
  });

  it('shows the duplicate-role error for the same question as patronymic and Group, and blocks save', async () => {
    const user = renderSplit();
    await choose(user, PATRONYMIC_LABEL, 'Група');

    expect(screen.getByText(uk.identity.errors.duplicateRole)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: uk.common.save }));
    expect(actions.countFormSubmissionsAction).not.toHaveBeenCalled();
    expect(actions.updateIdentityFieldsAction).not.toHaveBeenCalled();
  });

  it('shows patronymicWithoutName for a patronymic without surname and first name, and blocks save', async () => {
    const user = renderSplit({ ...SPLIT, surnameQuestion: null, firstNameQuestion: null });
    await choose(user, PATRONYMIC_LABEL, 'По батькові');

    expect(screen.getByText(uk.identity.errors.patronymicWithoutName)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: uk.common.save }));
    expect(actions.countFormSubmissionsAction).not.toHaveBeenCalled();
    expect(actions.updateIdentityFieldsAction).not.toHaveBeenCalled();
  });

  it('saves a valid patronymic after the confirmation with the number of Submissions', async () => {
    actions.countFormSubmissionsAction.mockResolvedValue({ ok: true, count: 9 });
    actions.updateIdentityFieldsAction.mockResolvedValue({ ok: true });
    const user = renderSplit();
    await choose(user, PATRONYMIC_LABEL, 'По батькові');
    expect(screen.queryByText(uk.identity.errors.patronymicWithoutName)).toBeNull();
    await user.click(screen.getByRole('button', { name: uk.common.save }));

    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(uk.formSettings.confirm.description(9, formatNumber(9)))).toBeTruthy();
    expect(actions.updateIdentityFieldsAction).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: uk.formSettings.confirm.save }));
    expect(actions.updateIdentityFieldsAction).toHaveBeenCalledWith(FORM_ID, {
      ...SPLIT,
      patronymicQuestion: 'По батькові',
    });
  });
});

describe('RematchBanner', () => {
  it('shows the count and re-matches only after confirmation with all Submissions of the Form', async () => {
    actions.countFormSubmissionsAction.mockResolvedValue({ ok: true, count: 12 });
    actions.rematchFormNowAction.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(<RematchBanner formId={FORM_ID} unmatchedCount={5} />);

    expect(screen.getByText(uk.formSettings.banner(5, formatNumber(5)))).toBeTruthy();
    await user.click(screen.getByRole('button', { name: uk.formSettings.rematch }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(uk.formSettings.confirm.description(12, formatNumber(12)))).toBeTruthy();
    expect(actions.rematchFormNowAction).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: uk.formSettings.confirm.rematch }));
    expect(actions.rematchFormNowAction).toHaveBeenCalledWith(FORM_ID);
  });
});
