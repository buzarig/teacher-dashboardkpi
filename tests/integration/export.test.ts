import ExcelJS from 'exceljs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/export/route';
import { db } from '@/lib/db/client';
import { teacherNotes } from '@/lib/db/schema';
import { toKyivExcelDate } from '@/lib/services/export';
import { ingestBatch } from '@/lib/services/sync';
import { uk } from '@/messages/uk';
import { insertForm, insertGroup, insertStudent, insertSubmission } from './helpers/db';

// cookies() is unavailable outside a Next request, so the session check is mocked.
const auth = vi.hoisted(() => ({ signedIn: true }));
vi.mock('@/lib/auth/dal', () => ({
  requireSessionOr401: vi.fn(async () =>
    auth.signedIn ? { id: 'test-session' } : Response.json({ error: 'unauthorized' }, { status: 401 }),
  ),
}));

// Lets a test make the export query fail; every other test uses the real service.
const exportFailure = vi.hoisted(() => ({ fail: false }));
vi.mock('@/lib/services/export', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/services/export')>();
  return {
    ...actual,
    loadExportInput: vi.fn(async () => {
      if (exportFailure.fail) throw new Error('export query failed');
      return actual.loadExportInput();
    }),
  };
});

const HEAD = [uk.export.columns.fullName, uk.export.columns.group, uk.export.columns.submittedAt];

beforeEach(() => {
  auth.signedIn = true;
  exportFailure.fail = false;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function readWorkbook(res: Response): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await res.arrayBuffer());
  return workbook;
}

function rowValues(worksheet: ExcelJS.Worksheet, rowNumber: number): unknown[] {
  const values = worksheet.getRow(rowNumber).values as unknown[];
  return values.slice(1); // exceljs rows are 1-based
}

function allText(workbook: ExcelJS.Workbook): string {
  const parts: string[] = [];
  workbook.eachSheet((worksheet) => {
    worksheet.eachRow((row) => {
      row.eachCell((cell) => {
        parts.push(String(cell.value));
      });
    });
  });
  return parts.join('\n');
}

describe('GET /api/export', () => {
  it('answers 401 JSON without a session', async () => {
    auth.signedIn = false;

    const res = await GET();

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthorized' });
  });

  it('answers 200 with the download headers and the Kyiv date in the file name', async () => {
    // 22:30 UTC on 30 November is already 1 December in Kyiv (UTC+2).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-30T22:30:00Z'));

    const res = await GET();

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(res.headers.get('Content-Disposition')).toBe(
      `attachment; filename="export-2026-12-01.xlsx"; filename*=UTF-8''%D0%A0%D0%B5%D0%B7%D1%83%D0%BB%D1%8C%D1%82%D0%B0%D1%82%D0%B8-2026-12-01.xlsx`,
    );
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('writes the matched Submissions of every Form, formatted, without Unmatched Submissions or Teacher Notes', async () => {
    const it21 = await insertGroup({ name: 'ІТ-21', normalizedName: 'іт21' });
    const kn31 = await insertGroup({ name: 'КН-31', normalizedName: 'кн31' });
    const petrenko = await insertStudent({ groupId: it21.id, fullName: 'Петренко Іван', normalizedName: 'петренко іван' });
    const avramenko = await insertStudent({ groupId: it21.id, fullName: 'Авраменко Олена', normalizedName: 'авраменко олена' });
    const shevchenko = await insertStudent({ groupId: kn31.id, fullName: 'Шевченко Тарас', normalizedName: 'шевченко тарас' });

    const survey = await insertForm({ title: 'Анкета' });
    const lab = await insertForm({ title: 'Лабораторна', connected: false });

    const firstAt = new Date('2026-07-01T09:15:00Z'); // summer time, UTC+3
    await insertSubmission({
      formId: survey.id,
      studentId: petrenko.id,
      submittedAt: firstAt,
      answers: [{ q: 'Питання 1', a: 'так' }],
    });
    await insertSubmission({
      formId: survey.id,
      studentId: avramenko.id,
      submittedAt: new Date('2026-07-02T10:00:00Z'),
      answers: [
        { q: 'Питання 1', a: 'ні' },
        { q: 'Питання 2', a: ['A', 'B'] },
      ],
    });
    await insertSubmission({
      formId: lab.id,
      studentId: shevchenko.id,
      submittedAt: new Date('2026-12-01T08:00:00Z'),
      answers: [{ q: 'Звіт', a: 'готово' }],
    });
    await insertSubmission({
      formId: survey.id,
      submittedAt: new Date('2026-07-03T10:00:00Z'),
      answers: [{ q: 'Питання 1', a: 'нерозпізнане-подання' }],
    });
    await db.insert(teacherNotes).values({ studentId: petrenko.id, body: 'нотатка-викладача' });

    const workbook = await readWorkbook(await GET());

    // Several Forms: one sheet per Form × Group with rows, ordered by Form title; the
    // disconnected Form's Submissions are included.
    expect(workbook.worksheets.map((worksheet) => worksheet.name)).toEqual([
      'ІТ-21 · Анкета',
      'КН-31 · Лабораторна',
    ]);

    const sheet = workbook.getWorksheet('ІТ-21 · Анкета')!;
    expect(rowValues(sheet, 1)).toEqual([...HEAD, 'Питання 1', 'Питання 2']);
    expect(sheet.getRow(1).getCell(1).font?.bold).toBe(true);
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', xSplit: 1, ySplit: 1 });
    expect(sheet.autoFilter).toBeTruthy();
    expect(sheet.rowCount).toBe(3);

    // Rows sorted by full name; a missing question is an empty cell; multi-value joined.
    expect(rowValues(sheet, 2)[0]).toBe('Авраменко Олена');
    expect(rowValues(sheet, 2)[4]).toBe('A; B');
    const petrenkoRow = sheet.getRow(3);
    expect(petrenkoRow.getCell(1).value).toBe('Петренко Іван');
    expect(petrenkoRow.getCell(5).value).toBeNull();

    // The timestamp is an Excel date holding the Kyiv wall-clock time.
    const dateCell = petrenkoRow.getCell(3);
    expect(dateCell.type).toBe(ExcelJS.ValueType.Date);
    expect(dateCell.value).toEqual(toKyivExcelDate(firstAt));
    expect((dateCell.value as Date).toISOString()).toBe('2026-07-01T12:15:00.000Z');
    expect(dateCell.numFmt).toBe('dd.mm.yyyy hh:mm');

    const labSheet = workbook.getWorksheet('КН-31 · Лабораторна')!;
    expect(rowValues(labSheet, 1)).toEqual([...HEAD, 'Звіт']);
    expect(rowValues(labSheet, 2).slice(0, 2)).toEqual(['Шевченко Тарас', 'КН-31']);

    const text = allText(workbook);
    expect(text).not.toContain('нерозпізнане-подання');
    expect(text).not.toContain('нотатка-викладача');
  });

  it('writes the displayed full name with the patronymic after a Sync of a split-mode Form', async () => {
    const googleFormId = 'EEEEEEEEEEEEEEEEEEEEEEEEe';
    await insertForm({ googleFormId });
    const result = await ingestBatch(
      {
        formId: googleFormId,
        title: 'Лабораторна робота 5',
        questions: ['Прізвище', "Ім'я", 'По батькові', 'Група'],
        submissions: [
          {
            responseId: 'r-1',
            submittedAt: '2026-11-30T10:00:00.000Z',
            answers: [
              { q: 'Прізвище', a: 'Коваль' },
              { q: "Ім'я", a: 'Ірина' },
              { q: 'По батькові', a: 'Петрівна' },
              { q: 'Група', a: 'ІТ-21' },
            ],
          },
        ],
      },
      null,
    );
    expect(result.status).toBe('ok');

    const workbook = await readWorkbook(await GET());

    const sheet = workbook.getWorksheet('ІТ-21')!;
    expect(sheet.getRow(2).getCell(1).value).toBe('Коваль Ірина Петрівна');
  });

  it('writes the single no-data sheet for an empty database', async () => {
    const workbook = await readWorkbook(await GET());

    expect(workbook.worksheets.map((worksheet) => worksheet.name)).toEqual([uk.export.sheetNoData]);
    const sheet = workbook.worksheets[0]!;
    expect(sheet.getCell('A1').value).toBe(uk.export.noDataMessage);
    expect(sheet.rowCount).toBe(1);
  });

  it('answers 500 {"error":"internal"} with no-store and logs only the error code when the export fails', async () => {
    exportFailure.fail = true;
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    const res = await GET();

    expect(res.status).toBe(500);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'internal' });
    expect(logSpy).toHaveBeenCalledWith(JSON.stringify({ event: 'export.error', code: 'internal' }));
    expect(logSpy.mock.calls.flat().join('\n')).not.toContain('export query failed');
  });
});
