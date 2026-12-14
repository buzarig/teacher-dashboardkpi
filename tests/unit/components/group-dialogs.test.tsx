// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GroupMergeDialog } from '@/components/groups/group-merge-dialog';
import { RenameGroupDialog } from '@/components/groups/rename-group-dialog';
import { formatNumber } from '@/lib/format';
import { uk } from '@/messages/uk';

const actions = vi.hoisted(() => ({
  renameGroupAction: vi.fn(),
  previewGroupMergeAction: vi.fn(),
  mergeGroupsAction: vi.fn(),
}));
vi.mock('@/app/(app)/groups/actions', () => actions);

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

const SOURCE = { id: '00000000-0000-4000-8000-000000000001', name: 'IT 21' };
const TARGET = { id: '00000000-0000-4000-8000-000000000002', name: 'ІТ-21' };
const OTHER = { id: '00000000-0000-4000-8000-000000000003', name: 'КН-31' };
const GROUPS = [SOURCE, TARGET, OTHER];

describe('RenameGroupDialog', () => {
  it('shows the empty-name refusal inline', async () => {
    actions.renameGroupAction.mockResolvedValue({ ok: false, code: 'empty' });
    const user = userEvent.setup();
    render(<RenameGroupDialog group={SOURCE} groups={GROUPS} />);

    await user.click(screen.getByRole('button', { name: uk.groups.rename.open }));
    const dialog = screen.getByRole('dialog', { name: uk.groups.rename.title(SOURCE.name) });
    const input = within(dialog).getByLabelText(uk.groups.rename.label);
    await user.clear(input);
    await user.click(within(dialog).getByRole('button', { name: uk.groups.rename.submit }));

    expect(actions.renameGroupAction).toHaveBeenCalledWith(SOURCE.id, '');
    expect(await within(dialog).findByText(uk.groups.errors.empty)).toBeTruthy();
  });

  it('names the conflicting Group and offers a Group Merge into it', async () => {
    actions.renameGroupAction.mockResolvedValue({ ok: false, code: 'conflict', conflictGroup: TARGET });
    actions.previewGroupMergeAction.mockResolvedValue({
      ok: true,
      source: SOURCE,
      target: TARGET,
      studentsMoved: 4,
      studentsAutoMerged: 1,
    });
    const user = userEvent.setup();
    render(<RenameGroupDialog group={SOURCE} groups={GROUPS} />);

    await user.click(screen.getByRole('button', { name: uk.groups.rename.open }));
    const dialog = screen.getByRole('dialog', { name: uk.groups.rename.title(SOURCE.name) });
    const input = within(dialog).getByLabelText(uk.groups.rename.label);
    await user.clear(input);
    await user.type(input, 'it21');
    await user.click(within(dialog).getByRole('button', { name: uk.groups.rename.submit }));

    expect(actions.renameGroupAction).toHaveBeenCalledWith(SOURCE.id, 'it21');
    expect(await within(dialog).findByText(uk.groups.rename.conflict(TARGET.name))).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: uk.groups.rename.mergeInstead(TARGET.name) }));

    // The Group Merge dialog opens with the conflicting Group already chosen as the target.
    const mergeDialog = await screen.findByRole('dialog', { name: uk.groups.merge.title(SOURCE.name) });
    expect(within(mergeDialog).getByRole('combobox', { name: uk.groups.merge.targetLabel }).textContent).toContain(
      TARGET.name,
    );
    await user.click(within(mergeDialog).getByRole('button', { name: uk.groups.merge.next }));

    expect(actions.previewGroupMergeAction).toHaveBeenCalledWith(SOURCE.id, TARGET.id);
    expect(await screen.findByRole('alertdialog', { name: uk.groups.merge.confirm.title })).toBeTruthy();
  });
});

describe('GroupMergeDialog', () => {
  it('offers the other Groups and confirms with both counts from the preview', async () => {
    actions.previewGroupMergeAction.mockResolvedValue({
      ok: true,
      source: SOURCE,
      target: TARGET,
      studentsMoved: 4,
      studentsAutoMerged: 1,
    });
    actions.mergeGroupsAction.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(<GroupMergeDialog source={SOURCE} groups={GROUPS} />);

    await user.click(screen.getByRole('button', { name: uk.groups.merge.open }));
    const dialog = screen.getByRole('dialog', { name: uk.groups.merge.title(SOURCE.name) });
    await user.click(within(dialog).getByRole('combobox', { name: uk.groups.merge.targetLabel }));
    const options = (await screen.findAllByRole('option')).map((option) => option.textContent);
    expect(options).toEqual([TARGET.name, OTHER.name]);
    await user.click(screen.getByRole('option', { name: TARGET.name }));
    await user.click(within(dialog).getByRole('button', { name: uk.groups.merge.next }));

    expect(actions.previewGroupMergeAction).toHaveBeenCalledWith(SOURCE.id, TARGET.id);
    const confirmation = await screen.findByRole('alertdialog', { name: uk.groups.merge.confirm.title });
    const c = uk.groups.merge.confirm;
    expect(within(confirmation).getByText(c.summary(SOURCE.name, TARGET.name))).toBeTruthy();
    expect(within(confirmation).getByText(c.moved(formatNumber(4)))).toBeTruthy();
    expect(within(confirmation).getByText(c.autoMerged(formatNumber(1)))).toBeTruthy();
    expect(within(confirmation).getByText(c.remembered(SOURCE.name, TARGET.name))).toBeTruthy();
    expect(within(confirmation).getByRole('button', { name: uk.common.cancel })).toBeTruthy();

    await user.click(within(confirmation).getByRole('button', { name: c.action }));
    expect(actions.mergeGroupsAction).toHaveBeenCalledWith(SOURCE.id, TARGET.id);
    expect(toastMock.success).toHaveBeenCalledWith(uk.groups.merge.merged);
  });

  it('shows a stale refusal of the Group Merge inline in the confirmation', async () => {
    actions.previewGroupMergeAction.mockResolvedValue({
      ok: true,
      source: SOURCE,
      target: OTHER,
      studentsMoved: 2,
      studentsAutoMerged: 0,
    });
    actions.mergeGroupsAction.mockResolvedValue({ ok: false, code: 'stale' });
    const user = userEvent.setup();
    render(<GroupMergeDialog source={SOURCE} groups={GROUPS} />);

    await user.click(screen.getByRole('button', { name: uk.groups.merge.open }));
    await user.click(screen.getByRole('combobox', { name: uk.groups.merge.targetLabel }));
    await user.click(await screen.findByRole('option', { name: OTHER.name }));
    await user.click(screen.getByRole('button', { name: uk.groups.merge.next }));

    const confirmation = await screen.findByRole('alertdialog', { name: uk.groups.merge.confirm.title });
    await user.click(within(confirmation).getByRole('button', { name: uk.groups.merge.confirm.action }));
    expect(await within(confirmation).findByText(uk.errors.stale)).toBeTruthy();
  });
});
