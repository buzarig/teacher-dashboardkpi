import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import type { Answer, AnswerValue } from '@/lib/db/schema';
import {
  buildWorkbookModel,
  type ExportSubmission,
  toKyivExcelDate,
  writeWorkbook,
} from '@/lib/services/export';
import { uk } from '@/messages/uk';

const HEAD = [uk.export.columns.fullName, uk.export.columns.group, uk.export.columns.submittedAt];

const groups = {
  it21: { id: 'g-it21', name: 'ІТ-21' },
  kn31: { id: 'g-kn31', name: 'КН-31' },
  empty: { id: 'g-empty', name: 'ПР-11' },
};

const formA = { id: 'f-a', title: 'Анкета' };
const formB = { id: 'f-b', title: 'Лабораторна' };

let studentSeq = 0;
const studentIds = new Map<string, string>();
function studentOf(fullName: string) {
  let id = studentIds.get(fullName);
  if (id === undefined) {
    id = `s-${++studentSeq}`;
    studentIds.set(fullName, id);
  }
  return { id, fullName };
}

function sub(
  form: { id: string; title: string },
  fullName: string,
  group: { id: string; name: string },
  iso: string,
  answers: Record<string, AnswerValue>,
): ExportSubmission {
  return {
    student: studentOf(fullName),
    group,
    form,
    submittedAt: new Date(iso),
    answers: Object.entries(answers).map(([q, a]): Answer => ({ q, a })),
  };
}

/** Ordered by submittedAt, as the export query returns it. */
function ordered(subs: ExportSubmission[]): ExportSubmission[] {
  return [...subs].sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime());
}

describe('buildWorkbookModel', () => {
  it('writes one sheet with the no-data message when there are no Submissions', () => {
    expect(buildWorkbookModel([])).toEqual({
      sheets: [{ name: uk.export.sheetNoData, header: [uk.export.noDataMessage], rows: [] }],
    });
  });

  it('makes one sheet per Group named after the Group when one Form has Submissions', () => {
    const model = buildWorkbookModel(
      ordered([
        sub(formA, 'Ковальчук Ольга', groups.kn31, '2026-11-01T10:00:00Z', { Оцінка: '5' }),
        sub(formA, 'Бондар Іван', groups.it21, '2026-11-02T10:00:00Z', { Оцінка: '4' }),
      ]),
    );
    expect(model.sheets.map((s) => s.name)).toEqual(['ІТ-21', 'КН-31']);
    expect(model.sheets[0]?.header).toEqual([...HEAD, 'Оцінка']);
    expect(model.sheets[0]?.rows).toEqual([
      ['Бондар Іван', 'ІТ-21', toKyivExcelDate(new Date('2026-11-02T10:00:00Z')), '4'],
    ]);
  });

  it('gives no sheet to a Group without rows', () => {
    // A Group can exist with Students that have no Submission (kept for a Teacher Note); such a
    // Group never reaches the input, so it never gets a sheet.
    const model = buildWorkbookModel([
      sub(formA, 'Бондар Іван', groups.it21, '2026-11-02T10:00:00Z', { Оцінка: '4' }),
    ]);
    expect(model.sheets.map((s) => s.name)).toEqual(['ІТ-21']);
    expect(model.sheets.map((s) => s.name)).not.toContain(groups.empty.name);
  });

  it('makes Form × Group sheets with only the combinations that have rows, ordered by Form then Group', () => {
    const model = buildWorkbookModel(
      ordered([
        sub(formB, 'Ковальчук Ольга', groups.kn31, '2026-11-01T10:00:00Z', { Лаба: 'так' }),
        sub(formA, 'Бондар Іван', groups.it21, '2026-11-02T10:00:00Z', { Оцінка: '4' }),
        sub(formA, 'Ковальчук Ольга', groups.kn31, '2026-11-03T10:00:00Z', { Оцінка: '5' }),
      ]),
    );
    expect(model.sheets.map((s) => s.name)).toEqual([
      'ІТ-21 · Анкета',
      'КН-31 · Анкета',
      'КН-31 · Лабораторна',
    ]);
    expect(model.sheets[2]?.header).toEqual([...HEAD, 'Лаба']);
    expect(model.sheets[2]?.rows).toEqual([
      ['Ковальчук Ольга', 'КН-31', toKyivExcelDate(new Date('2026-11-01T10:00:00Z')), 'так'],
    ]);
  });

  it('uses the latest Submission per Student', () => {
    const model = buildWorkbookModel(
      ordered([
        sub(formA, 'Бондар Іван', groups.it21, '2026-11-01T10:00:00Z', { Оцінка: '3' }),
        sub(formA, 'Бондар Іван', groups.it21, '2026-11-05T10:00:00Z', { Оцінка: '5' }),
        sub(formA, 'Бондар Іван', groups.it21, '2026-11-03T10:00:00Z', { Оцінка: '4' }),
      ]),
    );
    expect(model.sheets).toHaveLength(1);
    expect(model.sheets[0]?.rows).toEqual([
      ['Бондар Іван', 'ІТ-21', toKyivExcelDate(new Date('2026-11-05T10:00:00Z')), '5'],
    ]);
  });

  it('orders columns by first appearance over all Submissions, keeping a removed question', () => {
    const model = buildWorkbookModel(
      ordered([
        // The old question «Старе питання» was later removed from the Form.
        sub(formA, 'Бондар Іван', groups.it21, '2026-11-01T10:00:00Z', { Оцінка: '3', 'Старе питання': 'так' }),
        sub(formA, 'Бондар Іван', groups.it21, '2026-11-04T10:00:00Z', { Оцінка: '5', Коментар: 'добре' }),
        sub(formA, 'Ковальчук Ольга', groups.it21, '2026-11-02T10:00:00Z', { Відгук: 'ок', Оцінка: '4' }),
      ]),
    );
    expect(model.sheets[0]?.header).toEqual([...HEAD, 'Оцінка', 'Старе питання', 'Відгук', 'Коментар']);
  });

  it('leaves the cell empty for a question the latest Submission lacks', () => {
    const model = buildWorkbookModel(
      ordered([
        sub(formA, 'Бондар Іван', groups.it21, '2026-11-01T10:00:00Z', { Оцінка: '4' }),
        sub(formA, 'Ковальчук Ольга', groups.it21, '2026-11-02T10:00:00Z', { Оцінка: '5', Коментар: 'добре' }),
      ]),
    );
    expect(model.sheets[0]?.header).toEqual([...HEAD, 'Оцінка', 'Коментар']);
    expect(model.sheets[0]?.rows.map((r) => r.slice(3))).toEqual([
      ['4', null],
      ['5', 'добре'],
    ]);
  });

  it('joins multi-value Answers with "; "', () => {
    const model = buildWorkbookModel([
      sub(formA, 'Бондар Іван', groups.it21, '2026-11-01T10:00:00Z', { Мови: ['JavaScript', 'Python', 'Go'] }),
    ]);
    expect(model.sheets[0]?.rows[0]?.[3]).toBe('JavaScript; Python; Go');
  });

  it('sorts rows by full name in Ukrainian alphabetical order', () => {
    const names = ['Єрмак Ігор', 'Ґудзь Євгенія', 'Іванов Петро', 'Гнатюк Анна', 'Їжакевич Олег', 'Абрамчук Яна'];
    const model = buildWorkbookModel(
      names.map((name, i) =>
        sub(formA, name, groups.it21, `2026-11-0${i + 1}T10:00:00Z`, { Оцінка: '5' }),
      ),
    );
    expect(model.sheets[0]?.rows.map((r) => r[0])).toEqual([
      'Абрамчук Яна',
      'Гнатюк Анна',
      'Ґудзь Євгенія',
      'Єрмак Ігор',
      'Іванов Петро',
      'Їжакевич Олег',
    ]);
  });

  it('makes long and duplicate sheet names unique within 31 characters', () => {
    const longGroup = { id: 'g-long', name: 'Дуже-довга-назва-групи-2026-осінь' };
    const sameTitleA = { id: 'f-1', title: 'Опитування про навчальний процес у семестрі' };
    const sameTitleB = { id: 'f-2', title: 'Опитування про навчальний процес у семестрі' };
    const model = buildWorkbookModel(
      ordered([
        sub(sameTitleA, 'Бондар Іван', longGroup, '2026-11-01T10:00:00Z', { Оцінка: '4' }),
        sub(sameTitleB, 'Бондар Іван', longGroup, '2026-11-02T10:00:00Z', { Оцінка: '5' }),
      ]),
    );
    const sheetNames = model.sheets.map((s) => s.name);
    expect(sheetNames).toHaveLength(2);
    for (const name of sheetNames) expect(name.length).toBeLessThanOrEqual(31);
    expect(new Set(sheetNames.map((n) => n.toLocaleLowerCase('uk'))).size).toBe(2);
    expect(sheetNames[0]?.endsWith('…')).toBe(true);
    expect(sheetNames[1]?.endsWith(' (2)')).toBe(true);
  });
});

describe('full-name column', () => {
  const LONG_NAME = 'Кондратенко-Ярошевська Олександра-Вікторія Святославівна';

  it('carries a 56-character name with patronymic unchanged and sizes column 1 to fit it', async () => {
    expect(LONG_NAME).toHaveLength(56);
    const model = buildWorkbookModel(
      ordered([
        sub(formA, LONG_NAME, groups.kn31, '2026-11-01T10:00:00Z', { Оцінка: '5' }),
        sub(formA, 'Бондар Іван', groups.kn31, '2026-11-02T10:00:00Z', { Оцінка: '4' }),
      ]),
    );
    expect(model.sheets[0]?.rows.map((r) => r[0])).toContain(LONG_NAME);

    const workbook = new ExcelJS.Workbook();
    const file = await writeWorkbook(model);
    await workbook.xlsx.load(new Uint8Array(file).buffer);
    const sheet = workbook.worksheets[0]!;
    const cell = sheet.getRow(2).getCell(1);
    expect(cell.value).toBe('Бондар Іван');
    const longCell = sheet.getRow(3).getCell(1);
    expect(longCell.value).toBe(LONG_NAME);
    expect(longCell.alignment?.wrapText).toBe(true);
    expect(sheet.getColumn(1).width).toBeGreaterThanOrEqual(58);
  });
});

describe('toKyivExcelDate', () => {
  it('encodes the Kyiv winter time (UTC+2) as UTC', () => {
    expect(toKyivExcelDate(new Date('2026-12-01T22:30:15Z'))).toEqual(new Date('2026-12-02T00:30:15Z'));
  });

  it('encodes the Kyiv summer time (UTC+3) as UTC', () => {
    expect(toKyivExcelDate(new Date('2026-07-15T21:05:00Z'))).toEqual(new Date('2026-07-16T00:05:00Z'));
  });

  it('writes midnight as hour 0, not 24', () => {
    expect(toKyivExcelDate(new Date('2026-01-10T22:00:00Z'))).toEqual(new Date('2026-01-11T00:00:00Z'));
  });
});
