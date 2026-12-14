// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MergeDialog } from '@/components/merge-dialog';
import type { PickerStudent } from '@/components/student-picker';
import { formatNumber } from '@/lib/format';
import { uk } from '@/messages/uk';

const actions = vi.hoisted(() => ({ previewMergeAction: vi.fn(), mergeStudentsAction: vi.fn() }));
vi.mock('@/app/(app)/students/[studentId]/actions', () => actions);

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast: toastMock }));

beforeAll(() => {
  // The command list scrolls the selected item into view; jsdom has no layout.
  Element.prototype.scrollIntoView ??= () => undefined;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => {
  cleanup();
  for (const mock of [...Object.values(actions), ...Object.values(toastMock)]) mock.mockReset();
});

const CURRENT: PickerStudent = {
  id: '00000000-0000-4000-8000-000000000001',
  fullName: 'Іваненко Олена',
  groupName: 'ІТ-22',
};
const OTHER: PickerStudent = {
  id: '00000000-0000-4000-8000-000000000002',
  fullName: 'Іваненко Олена',
  groupName: 'ІТ-21',
};
const THIRD: PickerStudent = {
  id: '00000000-0000-4000-8000-000000000003',
  fullName: 'Мельник Тарас',
  groupName: 'КН-31',
};

function previewOf(source: PickerStudent, target: PickerStudent, submissionsMoved: number) {
  return { ok: true, source, target, submissionsMoved };
}

async function openAndPick(options: { swap?: boolean; pick?: PickerStudent } = {}) {
  const user = userEvent.setup();
  render(<MergeDialog studentId={CURRENT.id} students={[CURRENT, OTHER, THIRD]} />);

  await user.click(screen.getByRole('button', { name: uk.merge.open }));
  const dialog = screen.getByRole('dialog', { name: uk.merge.title });
  if (options.swap) await user.click(within(dialog).getByRole('button', { name: uk.merge.swap }));

  const pick = options.pick ?? OTHER;
  const option = within(dialog)
    .getAllByRole('option')
    .find((item) => item.textContent === `${pick.fullName} · ${pick.groupName}`);
  await user.click(option!);
  return user;
}

describe('MergeDialog', () => {
  it('offers every other Student, but not the current one', async () => {
    const user = userEvent.setup();
    render(<MergeDialog studentId={CURRENT.id} students={[CURRENT, OTHER, THIRD]} />);
    await user.click(screen.getByRole('button', { name: uk.merge.open }));

    const options = screen.getAllByRole('option').map((option) => option.textContent);
    expect(options).toEqual(['Іваненко Олена · ІТ-21', 'Мельник Тарас · КН-31']);
  });

  it('removes the current Student by default and confirms with the names and the count', async () => {
    actions.previewMergeAction.mockResolvedValue(previewOf(CURRENT, OTHER, 3));
    await openAndPick();

    expect(actions.previewMergeAction).toHaveBeenCalledWith(CURRENT.id, OTHER.id);
    const confirmation = await screen.findByRole('alertdialog', { name: uk.merge.confirm.title });
    expect(within(confirmation).getByText(uk.merge.confirm.removed(CURRENT.fullName, CURRENT.groupName))).toBeTruthy();
    expect(within(confirmation).getByText(uk.merge.confirm.kept(OTHER.fullName, OTHER.groupName))).toBeTruthy();
    expect(within(confirmation).getByText(uk.merge.confirm.moved(formatNumber(3)))).toBeTruthy();
    expect(within(confirmation).getByRole('button', { name: uk.merge.confirm.action })).toBeTruthy();
    expect(within(confirmation).getByRole('button', { name: uk.common.cancel })).toBeTruthy();
  });

  it('keeps the current Student when swapped', async () => {
    actions.previewMergeAction.mockResolvedValue(previewOf(THIRD, CURRENT, 1));
    await openAndPick({ swap: true, pick: THIRD });

    expect(actions.previewMergeAction).toHaveBeenCalledWith(THIRD.id, CURRENT.id);
    const confirmation = await screen.findByRole('alertdialog', { name: uk.merge.confirm.title });
    expect(within(confirmation).getByText(uk.merge.confirm.removed(THIRD.fullName, THIRD.groupName))).toBeTruthy();
    expect(within(confirmation).getByText(uk.merge.confirm.kept(CURRENT.fullName, CURRENT.groupName))).toBeTruthy();
    expect(within(confirmation).getByText(uk.merge.confirm.moved(formatNumber(1)))).toBeTruthy();
  });

  it('shows a long full name complete in the option and the confirmation', async () => {
    const long: PickerStudent = {
      id: '00000000-0000-4000-8000-000000000004',
      fullName: 'Кондратенко-Ярошевська Олександра-Вікторія Святославівна',
      groupName: 'КН-31',
    };
    actions.previewMergeAction.mockResolvedValue(previewOf(CURRENT, long, 1));
    const user = userEvent.setup();
    render(<MergeDialog studentId={CURRENT.id} students={[CURRENT, long]} />);
    await user.click(screen.getByRole('button', { name: uk.merge.open }));

    await user.click(screen.getByRole('option', { name: (name) => name.startsWith(long.fullName) }));

    const confirmation = await screen.findByRole('alertdialog', { name: uk.merge.confirm.title });
    expect(within(confirmation).getByText(uk.merge.confirm.kept(long.fullName, long.groupName))).toBeTruthy();
    expect(confirmation.textContent).toContain(long.fullName);
  });

  it('marks the swap toggle as pressed and explains the direction', async () => {
    const user = userEvent.setup();
    render(<MergeDialog studentId={CURRENT.id} students={[CURRENT, OTHER]} />);
    await user.click(screen.getByRole('button', { name: uk.merge.open }));

    const toggle = screen.getByRole('button', { name: uk.merge.swap });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText(uk.merge.description)).toBeTruthy();

    await user.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(uk.merge.descriptionSwapped)).toBeTruthy();
  });

  it('shows the sameStudent refusal inline', async () => {
    actions.previewMergeAction.mockResolvedValue({ ok: false, code: 'merge.errors.sameStudent' });
    await openAndPick();

    const dialog = screen.getByRole('dialog', { name: uk.merge.title });
    expect(await within(dialog).findByText(uk.merge.errors.sameStudent)).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('shows a stale refusal of the Merge inline in the confirmation', async () => {
    actions.previewMergeAction.mockResolvedValue(previewOf(CURRENT, OTHER, 2));
    actions.mergeStudentsAction.mockResolvedValue({ ok: false, code: 'merge.errors.stale' });
    const user = await openAndPick();

    const confirmation = await screen.findByRole('alertdialog', { name: uk.merge.confirm.title });
    await user.click(within(confirmation).getByRole('button', { name: uk.merge.confirm.action }));

    expect(actions.mergeStudentsAction).toHaveBeenCalledWith(CURRENT.id, OTHER.id);
    expect(await within(confirmation).findByText(uk.merge.errors.stale)).toBeTruthy();
  });
});
