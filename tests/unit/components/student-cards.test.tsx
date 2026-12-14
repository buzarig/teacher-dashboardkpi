// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { StudentsTable } from '@/components/students-table';
import type { StudentListRow } from '@/lib/domain/studentList';
import { formatDateTime, formatNumber } from '@/lib/format';
import { uk } from '@/messages/uk';

// The Student list on narrow screens: cards that are one link each, and a sort select with the
// table's three sorts (Requirements 12.4, 26.1, 27.5, 27.8).

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/students',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/hooks/use-breakpoint', () => ({ useBreakpoint: () => 'narrow' }));

beforeAll(() => {
  // Pointer capture and scrolling used by the select popup are missing in jsdom.
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => undefined;
  Element.prototype.scrollIntoView ??= () => undefined;
});

afterEach(() => {
  cleanup();
  router.push.mockReset();
  router.replace.mockReset();
});

const IT21 = { id: '0b6f3c1e-0000-4000-8000-000000000001', name: 'ІТ-21' };
const KN31 = { id: '0b6f3c1e-0000-4000-8000-000000000002', name: 'КН-31' };

const LONG_NAME = 'Кондратенко-Ярошевська Олександра-Вікторія Святославівна';

function row(
  id: string,
  fullName: string,
  group: { id: string; name: string },
  count = 0,
  day?: number,
): StudentListRow {
  return {
    id,
    fullName,
    groupId: group.id,
    groupName: group.name,
    submissionCount: count,
    latestSubmittedAt: day === undefined ? null : new Date(Date.UTC(2026, 10, day, 12, 5)),
  };
}

// Deliberately out of order; «Ґ», «Є», «І» test the Ukrainian alphabet.
const STUDENTS: StudentListRow[] = [
  row('s1', 'Ющенко Ярина Петрівна', IT21, 1, 20),
  row('s2', 'Іваненко Олена Миколаївна', KN31, 2, 25),
  row('s3', 'Ґудзь Євгенія Олегівна', IT21),
  row('s4', 'Гончар Ігор Васильович', KN31, 3, 28),
  row('s5', LONG_NAME, IT21, 1, 22),
  row('s6', 'Єременко Олег Іванович', KN31),
];

function renderCards() {
  const user = userEvent.setup();
  render(<StudentsTable students={STUDENTS} groups={[IT21, KN31]} />);
  return user;
}

const list = () => screen.getByRole('list', { name: uk.students.listLabel });

/** The card of every Student, in display order. */
const cards = () => within(list()).getAllByRole('listitem');

/** Full names of the cards, in display order. */
const names = () => cards().map((card) => within(card).getByRole('link').textContent ?? '');

async function chooseSort(user: ReturnType<typeof userEvent.setup>, label: string): Promise<void> {
  await user.click(screen.getByRole('combobox', { name: uk.students.sort.label }));
  await user.click(await screen.findByRole('option', { name: label }));
}

describe('StudentCards', () => {
  it('renders the cards instead of the table', () => {
    renderCards();
    expect(screen.queryByRole('table')).toBeNull();
    expect(cards()).toHaveLength(STUDENTS.length);
  });

  it('makes each card one link to the Dossier named with the complete full name', () => {
    renderCards();
    for (const card of cards()) {
      expect(within(card).getAllByRole('link')).toHaveLength(1);
    }
    const link = screen.getByRole('link', { name: LONG_NAME });
    expect(LONG_NAME).toHaveLength(56);
    expect(link.textContent).toBe(LONG_NAME);
    expect(link.getAttribute('href')).toBe('/students/s5');
  });

  it('shows the Group, the Submission count and the latest Submission time', () => {
    renderCards();
    const card = screen.getByRole('link', { name: 'Іваненко Олена Миколаївна' }).closest('li')!;
    const text = card.textContent ?? '';
    expect(text).toContain('КН-31');
    expect(text).toContain(uk.students.submissions(2, formatNumber(2)));
    expect(text).toContain(uk.students.card.latest(formatDateTime(new Date(Date.UTC(2026, 10, 25, 12, 5)))));
  });

  it('shows the "none" text for a Student without Submissions', () => {
    renderCards();
    const card = screen.getByRole('link', { name: 'Ґудзь Євгенія Олегівна' }).closest('li')!;
    expect(within(card).getByText(uk.students.card.none)).toBeTruthy();
    expect(card.textContent).toContain(uk.students.submissions(0, formatNumber(0)));
  });

  it('offers the six sort options in order, starting with the full name А–Я', async () => {
    const user = renderCards();
    const select = screen.getByRole('combobox', { name: uk.students.sort.label });
    expect(select.textContent).toContain(uk.students.sort.fullNameAsc);

    await user.click(select);
    const listbox = await screen.findByRole('listbox');
    expect(within(listbox).getAllByRole('option').map((o) => o.textContent)).toEqual([
      uk.students.sort.fullNameAsc,
      uk.students.sort.fullNameDesc,
      uk.students.sort.groupAsc,
      uk.students.sort.groupDesc,
      uk.students.sort.latestDesc,
      uk.students.sort.latestAsc,
    ]);
  });

  it('sorts the cards by each option in Ukrainian order', async () => {
    const user = renderCards();
    const byName = [
      'Гончар Ігор Васильович',
      'Ґудзь Євгенія Олегівна',
      'Єременко Олег Іванович',
      'Іваненко Олена Миколаївна',
      LONG_NAME,
      'Ющенко Ярина Петрівна',
    ];
    expect(names()).toEqual(byName);

    await chooseSort(user, uk.students.sort.fullNameDesc);
    expect(names()).toEqual([...byName].reverse());

    await chooseSort(user, uk.students.sort.groupAsc);
    expect(names()).toEqual([
      'Ґудзь Євгенія Олегівна',
      LONG_NAME,
      'Ющенко Ярина Петрівна',
      'Гончар Ігор Васильович',
      'Єременко Олег Іванович',
      'Іваненко Олена Миколаївна',
    ]);

    await chooseSort(user, uk.students.sort.groupDesc);
    expect(names()).toEqual([
      'Іваненко Олена Миколаївна',
      'Єременко Олег Іванович',
      'Гончар Ігор Васильович',
      'Ющенко Ярина Петрівна',
      LONG_NAME,
      'Ґудзь Євгенія Олегівна',
    ]);

    const noSubmission = new Set(['Ґудзь Євгенія Олегівна', 'Єременко Олег Іванович']);

    await chooseSort(user, uk.students.sort.latestDesc);
    expect(names().slice(0, 4)).toEqual([
      'Гончар Ігор Васильович',
      'Іваненко Олена Миколаївна',
      LONG_NAME,
      'Ющенко Ярина Петрівна',
    ]);
    expect(new Set(names().slice(-2))).toEqual(noSubmission);

    await chooseSort(user, uk.students.sort.latestAsc);
    expect(names().slice(0, 4)).toEqual([
      'Ющенко Ярина Петрівна',
      LONG_NAME,
      'Іваненко Олена Миколаївна',
      'Гончар Ігор Васильович',
    ]);
    expect(new Set(names().slice(-2))).toEqual(noSubmission);
  });

  it('finds a Student by the patronymic part of the full name', async () => {
    const user = renderCards();
    await user.type(screen.getByLabelText(uk.students.searchLabel), 'святославівна');
    expect(names()).toEqual([LONG_NAME]);
    expect(screen.getByText(uk.students.count(1, formatNumber(1)))).toBeTruthy();
  });

  it('keeps the search, the Group filter and the sort select in the sticky filter bar', () => {
    renderCards();
    const bar = document.querySelector('[data-sticky-filter]') as HTMLElement;
    expect(within(bar).getByLabelText(uk.students.searchLabel)).toBeTruthy();
    expect(within(bar).getByRole('combobox', { name: uk.students.groupLabel })).toBeTruthy();
    expect(within(bar).getByRole('combobox', { name: uk.students.sort.label })).toBeTruthy();
  });
});
