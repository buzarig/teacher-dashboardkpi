// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PickerStudent } from '@/components/student-picker';
import { UnmatchedItem } from '@/components/unmatched-item';
import { formatDateTime } from '@/lib/format';
import type { UnmatchedSubmission } from '@/lib/services/unmatched';
import { uk } from '@/messages/uk';

const actions = vi.hoisted(() => ({ assignToStudentAction: vi.fn(), assignByIdentityAction: vi.fn() }));
vi.mock('@/app/(app)/unmatched/actions', () => actions);

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeAll(() => {
  // The command list scrolls the selected item into view; jsdom has no layout.
  Element.prototype.scrollIntoView ??= () => undefined;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(cleanup);

const SUBMITTED_AT = new Date('2026-11-27T09:20:00Z');

function submission(unmatchedReason: UnmatchedSubmission['unmatchedReason']): UnmatchedSubmission {
  return {
    id: '7c9e6679-7425-40de-944b-e07fc1f09a01',
    formTitle: 'Лабораторна робота 3',
    submittedAt: SUBMITTED_AT,
    unmatchedReason,
    answers: [
      { q: 'ПІБ', a: 'Мельник Тарас' },
      { q: 'Номер лабораторної', a: '3' },
    ],
  };
}

describe('UnmatchedItem', () => {
  it.each([
    ['identity_fields_unset', 'У налаштуваннях форми не визначено питання з ПІБ або групою'],
    ['identity_answer_empty', 'У поданні не заповнено ПІБ або групу'],
  ] as const)('renders the verbatim message for %s', (reason, message) => {
    render(<UnmatchedItem submission={submission(reason)} students={[]} />);
    expect(screen.getByText(message)).toBeTruthy();
  });

  it('shows the Form title, the time and all Answers', () => {
    render(<UnmatchedItem submission={submission('identity_answer_empty')} students={[]} />);
    expect(screen.getByRole('heading', { name: /Лабораторна робота 3/ })).toBeTruthy();
    expect(screen.getByText(formatDateTime(SUBMITTED_AT))).toBeTruthy();
    expect(screen.getByText('Мельник Тарас')).toBeTruthy();
    expect(screen.getByText('Номер лабораторної')).toBeTruthy();
  });

  it('shows a long full name complete in the picker option and the confirmation', async () => {
    const student: PickerStudent = {
      id: '00000000-0000-4000-8000-000000000005',
      fullName: 'Кондратенко-Ярошевська Олександра-Вікторія Святославівна',
      groupName: 'КН-31',
    };
    const user = userEvent.setup();
    render(<UnmatchedItem submission={submission('identity_answer_empty')} students={[student]} />);
    await user.click(screen.getByRole('button', { name: uk.unmatched.assignToStudent }));

    await user.click(screen.getByRole('option', { name: (name) => name.startsWith(student.fullName) }));

    const confirmation = await screen.findByRole('alertdialog', { name: uk.unmatched.confirm.title });
    expect(confirmation.textContent).toContain(uk.unmatched.confirm.description(student.fullName, student.groupName));
    expect(confirmation.textContent).toContain(student.fullName);
  });
});
