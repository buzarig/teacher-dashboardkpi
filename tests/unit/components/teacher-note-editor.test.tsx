// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TeacherNoteEditor } from '@/components/teacher-note-editor';
import { uk } from '@/messages/uk';

const actions = vi.hoisted(() => ({ saveTeacherNoteAction: vi.fn() }));
vi.mock('@/app/(app)/students/[studentId]/actions', () => actions);

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast: toastMock }));

afterEach(() => {
  cleanup();
  for (const mock of [...Object.values(actions), ...Object.values(toastMock)]) mock.mockReset();
});

const STUDENT_ID = '7c9e6679-7425-40de-944b-e07fc1f09a01';

function renderEditor(body: string | null = 'Сильна в Git') {
  const user = userEvent.setup();
  render(<TeacherNoteEditor studentId={STUDENT_ID} body={body} />);
  return user;
}

function field(): HTMLTextAreaElement {
  return screen.getByRole('textbox', { name: uk.notes.title });
}

describe('TeacherNoteEditor', () => {
  it('shows the stored note in a labelled field', () => {
    renderEditor();
    expect(screen.getByRole('heading', { name: uk.notes.title })).toBeTruthy();
    expect(field().value).toBe('Сильна в Git');
  });

  it('keeps the typed text and shows the error under the field when the save fails', async () => {
    actions.saveTeacherNoteAction.mockResolvedValue({ ok: false, code: 'generic' });
    const user = renderEditor();

    await user.clear(field());
    await user.type(field(), 'Нова нотатка{enter}другий рядок');
    await user.click(screen.getByRole('button', { name: uk.common.save }));

    expect(await screen.findByText(uk.errors.generic)).toBeTruthy();
    expect(actions.saveTeacherNoteAction).toHaveBeenCalledWith(STUDENT_ID, 'Нова нотатка\nдругий рядок');
    expect(field().value).toBe('Нова нотатка\nдругий рядок');
    expect(field().getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(field().getAttribute('aria-describedby')!)?.textContent).toBe(uk.errors.generic);
    expect(toastMock.error).toHaveBeenCalledWith(uk.errors.generic);
    expect(screen.queryByText(uk.common.saved)).toBeNull();
  });

  it('keeps the typed text when the action throws', async () => {
    actions.saveTeacherNoteAction.mockRejectedValue(new Error('network'));
    const user = renderEditor(null);

    await user.type(field(), 'Нотатка');
    await user.click(screen.getByRole('button', { name: uk.common.save }));

    expect(await screen.findByText(uk.errors.generic)).toBeTruthy();
    expect(field().value).toBe('Нотатка');
  });

  it('shows the stale error for a Student that no longer exists', async () => {
    actions.saveTeacherNoteAction.mockResolvedValue({ ok: false, code: 'stale' });
    const user = renderEditor();

    await user.click(screen.getByRole('button', { name: uk.common.save }));

    expect(await screen.findByText(uk.errors.stale)).toBeTruthy();
    expect(field().value).toBe('Сильна в Git');
  });

  it('shows «Збережено» inline and a toast after a successful save', async () => {
    actions.saveTeacherNoteAction.mockResolvedValue({ ok: true });
    const user = renderEditor();

    await user.type(field(), '!');
    await user.click(screen.getByRole('button', { name: uk.common.save }));

    expect(await screen.findByText(uk.common.saved)).toBeTruthy();
    expect(actions.saveTeacherNoteAction).toHaveBeenCalledWith(STUDENT_ID, 'Сильна в Git!');
    expect(toastMock.success).toHaveBeenCalledWith(uk.common.saved);
    expect(field().getAttribute('aria-invalid')).toBeNull();
  });
});
