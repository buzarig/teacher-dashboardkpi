// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { StudentPicker, type PickerStudent } from '@/components/student-picker';
import { uk } from '@/messages/uk';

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

const STUDENTS: PickerStudent[] = [
  { id: '00000000-0000-4000-8000-000000000001', fullName: 'Сімʼяненко Олег', groupName: 'КН-31' },
  { id: '00000000-0000-4000-8000-000000000002', fullName: 'Мельник Тарас', groupName: 'ІТ-21' },
  { id: '00000000-0000-4000-8000-000000000003', fullName: 'Мельник Тарас', groupName: 'ІТ-22' },
  { id: '00000000-0000-4000-8000-000000000004', fullName: 'Ґудзь Євгенія', groupName: 'КН-31' },
];

function renderPicker(props: { excludeId?: string } = {}) {
  const onSelect = vi.fn();
  const user = userEvent.setup();
  render(<StudentPicker students={STUDENTS} onSelect={onSelect} {...props} />);
  return { user, onSelect };
}

function search(): HTMLInputElement {
  return screen.getByRole('combobox', { name: uk.picker.searchLabel });
}

function optionTexts(): string[] {
  return screen.queryAllByRole('option').map((option) => option.textContent ?? '');
}

describe('StudentPicker', () => {
  it('lists Students from every Group as «ПІБ · Група» in Ukrainian order', () => {
    renderPicker();
    expect(optionTexts()).toEqual([
      'Ґудзь Євгенія · КН-31',
      'Мельник Тарас · ІТ-21',
      'Мельник Тарас · ІТ-22',
      'Сімʼяненко Олег · КН-31',
    ]);
  });

  it('matches apostrophe variants of the full name', async () => {
    const { user } = renderPicker();
    await user.type(search(), "сім'ян");
    expect(optionTexts()).toEqual(['Сімʼяненко Олег · КН-31']);

    await user.clear(search());
    await user.type(search(), 'Сім’ян');
    expect(optionTexts()).toEqual(['Сімʼяненко Олег · КН-31']);
  });

  it('ignores case and extra spaces', async () => {
    const { user } = renderPicker();
    await user.type(search(), '  МЕЛЬНИК   тарас ');
    expect(optionTexts()).toEqual(['Мельник Тарас · ІТ-21', 'Мельник Тарас · ІТ-22']);
  });

  it('shows the empty message when nothing matches', async () => {
    const { user } = renderPicker();
    await user.type(search(), 'Шевченко');
    expect(optionTexts()).toEqual([]);
    expect(screen.getByText(uk.picker.empty)).toBeTruthy();
  });

  it('hides the excluded Student', () => {
    renderPicker({ excludeId: STUDENTS[1]!.id });
    expect(optionTexts()).toEqual([
      'Ґудзь Євгенія · КН-31',
      'Мельник Тарас · ІТ-22',
      'Сімʼяненко Олег · КН-31',
    ]);
  });

  it('selects the highlighted Student with Enter', async () => {
    const { user, onSelect } = renderPicker();
    await user.type(search(), 'мельник');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(STUDENTS[2]);
  });

  it('selects the first result with Enter right after typing', async () => {
    const { user, onSelect } = renderPicker();
    await user.type(search(), 'ґудзь{Enter}');
    expect(onSelect).toHaveBeenCalledWith(STUDENTS[3]);
  });

  it('names the option with the complete full name, however long', () => {
    const student: PickerStudent = {
      id: '00000000-0000-4000-8000-000000000005',
      fullName: 'Кондратенко-Ярошевська Олександра-Вікторія Святославівна',
      groupName: 'КН-31',
    };
    render(<StudentPicker students={[student]} onSelect={vi.fn()} />);
    const option = screen.getByRole('option', { name: (name) => name.startsWith(student.fullName) });
    expect(option.textContent).toContain(student.fullName);
  });
});
