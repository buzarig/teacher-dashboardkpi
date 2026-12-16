// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { StudentsTable } from '@/components/students-table';
import type { StudentListRow } from '@/lib/domain/studentList';
import { formatNumber } from '@/lib/format';
import { uk } from '@/messages/uk';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
const search = vi.hoisted(() => ({ params: new URLSearchParams() }));

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/students',
  useSearchParams: () => search.params,
}));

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
  search.params = new URLSearchParams();
});

const IT21 = { id: '0b6f3c1e-0000-4000-8000-000000000001', name: 'ІТ-21' };
const KN31 = { id: '0b6f3c1e-0000-4000-8000-000000000002', name: 'КН-31' };
const EMPTY = { id: '0b6f3c1e-0000-4000-8000-000000000003', name: 'ПМ-11' };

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

// Deliberately out of order; «Ґ», «Є», «І», «Ї» test the Ukrainian alphabet.
const STUDENTS: StudentListRow[] = [
  row('s1', 'Ющенко Ярина', IT21, 1, 20),
  row('s2', 'Іваненко Олена', KN31, 2, 25),
  row('s3', 'Ґудзь Євгенія', IT21),
  row('s4', 'Гончар Ігор', KN31, 3, 28),
  row('s5', 'Їжакевич Сергій', IT21, 1, 22),
  row('s6', 'Єременко Олег', KN31),
  row('s7', 'Ковальʼчук Дарʼя', IT21, 1, 18),
];

function renderTable(students = STUDENTS) {
  const user = userEvent.setup();
  render(<StudentsTable students={students} groups={[IT21, KN31, EMPTY]} />);
  return user;
}

/** Full names of the body rows, in display order. */
function names(): string[] {
  const [, body] = screen.getAllByRole('rowgroup');
  return within(body)
    .getAllByRole('row')
    .map((r) => within(r).getByRole('link').textContent ?? '');
}

async function chooseGroup(user: ReturnType<typeof userEvent.setup>, name: string): Promise<void> {
  await user.click(screen.getByRole('combobox', { name: uk.students.groupLabel }));
  await user.click(await screen.findByRole('option', { name }));
}

describe('StudentsTable', () => {
  it('clears the group filter when navigating back to the directory on the same page', () => {
    search.params.set('group', IT21.id);
    const props = { students: STUDENTS, groups: [IT21, KN31, EMPTY] };
    const view = render(<StudentsTable {...props} />);
    expect(names()).toHaveLength(4);
    search.params = new URLSearchParams();
    view.rerender(<StudentsTable {...props} />);
    expect(names()).toHaveLength(STUDENTS.length);
    expect(screen.getByRole('combobox', { name: uk.students.groupLabel }).textContent).toBe(uk.students.allGroups);
  });

  it('shows every Student in Ukrainian alphabetical order by default', () => {
    renderTable();
    expect(names()).toEqual([
      'Гончар Ігор',
      'Ґудзь Євгенія',
      'Єременко Олег',
      'Іваненко Олена',
      'Їжакевич Сергій',
      'Ковальʼчук Дарʼя',
      'Ющенко Ярина',
    ]);
    expect(screen.getByRole('columnheader', { name: uk.students.columns.fullName }).getAttribute('aria-sort')).toBe(
      'ascending',
    );
    expect(screen.getByText(uk.students.count(7, formatNumber(7)))).toBeTruthy();
  });

  it('links each name to its Dossier', () => {
    renderTable();
    expect(screen.getByRole('link', { name: 'Ґудзь Євгенія' }).getAttribute('href')).toBe('/students/s3');
  });

  it('filters by normalized name while typing and writes the search to the URL', async () => {
    const user = renderTable();
    // Different case, a typographic apostrophe instead of ʼ and extra spaces.
    await user.type(screen.getByLabelText(uk.students.searchLabel), '  КОВАЛЬ’ЧУК  ');

    expect(names()).toEqual(['Ковальʼчук Дарʼя']);
    expect(screen.getByText(uk.students.count(1, formatNumber(1)))).toBeTruthy();
    await vi.waitFor(() =>
      expect(router.replace).toHaveBeenLastCalledWith(
        `/students?${new URLSearchParams({ q: '  КОВАЛЬ’ЧУК  ' }).toString()}`,
        { scroll: false },
      ),
    );
  });

  it('filters by the selected Group and combines it with the search (AND)', async () => {
    const user = renderTable();
    await chooseGroup(user, 'КН-31');
    expect(names()).toEqual(['Гончар Ігор', 'Єременко Олег', 'Іваненко Олена']);

    await user.type(screen.getByLabelText(uk.students.searchLabel), 'ен');
    expect(names()).toEqual(['Єременко Олег', 'Іваненко Олена']);
    await vi.waitFor(() =>
      expect(router.replace).toHaveBeenLastCalledWith(`/students?q=${encodeURIComponent('ен')}&group=${KN31.id}`, {
        scroll: false,
      }),
    );
  });

  it('lists «Усі групи» and every Group, including empty ones', async () => {
    const user = renderTable();
    await user.click(screen.getByRole('combobox', { name: uk.students.groupLabel }));
    const listbox = await screen.findByRole('listbox');
    expect(within(listbox).getAllByRole('option').map((o) => o.textContent)).toEqual([
      uk.students.allGroups,
      'ІТ-21',
      'КН-31',
      'ПМ-11',
    ]);
  });

  it('starts from the search and Group in the URL', () => {
    search.params = new URLSearchParams({ q: 'о', group: IT21.id });
    renderTable();
    expect(names()).toEqual(['Ковальʼчук Дарʼя', 'Ющенко Ярина']);
    expect(screen.getByLabelText(uk.students.searchLabel)).toHaveProperty('value', 'о');
  });

  it('shows the no-Students empty state with a link to the Forms screen', () => {
    renderTable([]);
    expect(screen.getByText(uk.students.empty.noStudents)).toBeTruthy();
    expect(screen.getByRole('link', { name: uk.students.empty.connectForm }).getAttribute('href')).toBe('/forms');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows the no-results state and resets the filters', async () => {
    const user = renderTable();
    await chooseGroup(user, 'ПМ-11');
    expect(screen.getByText(uk.students.empty.noResults)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();

    await user.click(screen.getByRole('button', { name: uk.students.empty.resetFilters }));
    expect(names()).toHaveLength(STUDENTS.length);
    expect(screen.getByRole('combobox', { name: uk.students.groupLabel }).textContent).toContain(
      uk.students.allGroups,
    );
    await vi.waitFor(() => expect(router.replace).toHaveBeenLastCalledWith('/students', { scroll: false }));
  });

  it('keeps Students with no Submission last when sorting by the latest Submission', async () => {
    const user = renderTable();
    const button = screen.getByRole('button', { name: uk.students.columns.latestSubmission });
    const noSubmission = new Set(['Ґудзь Євгенія', 'Єременко Олег']);

    await user.click(button);
    expect(screen.getByRole('columnheader', { name: uk.students.columns.latestSubmission }).getAttribute('aria-sort')).toBe(
      'descending',
    );
    expect(names().slice(0, 5)).toEqual([
      'Гончар Ігор',
      'Іваненко Олена',
      'Їжакевич Сергій',
      'Ющенко Ярина',
      'Ковальʼчук Дарʼя',
    ]);
    expect(new Set(names().slice(-2))).toEqual(noSubmission);

    await user.click(button);
    expect(screen.getByRole('columnheader', { name: uk.students.columns.latestSubmission }).getAttribute('aria-sort')).toBe(
      'ascending',
    );
    expect(names().slice(0, 5)).toEqual([
      'Ковальʼчук Дарʼя',
      'Ющенко Ярина',
      'Їжакевич Сергій',
      'Іваненко Олена',
      'Гончар Ігор',
    ]);
    expect(new Set(names().slice(-2))).toEqual(noSubmission);
  });
});
