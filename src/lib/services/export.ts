import { asc, eq, isNotNull } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import { db } from '@/lib/db/client';
import { type Answer, forms, groups, students, submissions } from '@/lib/db/schema';
import { answerDisplay, ukCollator } from '@/lib/domain/normalize';
import { makeSheetName } from '@/lib/domain/sheetNames';
import { titlesInFirstAppearanceOrder } from '@/lib/domain/titles';
import { uk } from '@/messages/uk';

// ---------- Pure core: workbook model (design 11, steps 1–4) ----------

/** One matched Submission with its Student, Group and Form, as the export reads it. */
export type ExportSubmission = {
  student: { id: string; fullName: string };
  group: { id: string; name: string };
  form: { id: string; title: string };
  submittedAt: Date;
  answers: readonly Answer[];
};

export type ExportCell = string | Date | null;

export type ExportSheet = { name: string; header: string[]; rows: ExportCell[][] };

export type WorkbookModel = { sheets: ExportSheet[] };

const kyivParts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Kyiv',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
  hourCycle: 'h23',
});

/**
 * The Kyiv wall-clock time of `date`, encoded as the same clock time in UTC. Excel dates carry
 * no time zone, so a writer that stores UTC shows the Kyiv time (Requirement 17.4).
 */
export function toKyivExcelDate(date: Date): Date {
  const parts = kyivParts.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return new Date(
    Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')),
  );
}

type FormData = {
  form: { id: string; title: string };
  /** Every Submission of the Form, in input (submittedAt) order. */
  all: ExportSubmission[];
  /** The latest Submission per Student (Requirement 16.4). */
  latest: Map<string, ExportSubmission>;
};

function rowOf(sub: ExportSubmission, columns: readonly string[]): ExportCell[] {
  const byTitle = new Map(sub.answers.map((answer) => [answer.q, answer.a] as const));
  return [
    sub.student.fullName,
    sub.group.name,
    toKyivExcelDate(sub.submittedAt),
    ...columns.map((title) => {
      const value = byTitle.get(title);
      return value === undefined ? null : answerDisplay(value);
    }),
  ];
}

/**
 * Pure. Turns matched Submissions (ordered by submittedAt) into the sheets, columns and rows
 * of the export workbook (design 11, Requirement 16.2–16.11).
 */
export function buildWorkbookModel(input: readonly ExportSubmission[]): WorkbookModel {
  const byForm = new Map<string, FormData>();
  for (const sub of input) {
    let data = byForm.get(sub.form.id);
    if (data === undefined) {
      data = { form: sub.form, all: [], latest: new Map() };
      byForm.set(sub.form.id, data);
    }
    data.all.push(sub);
    const current = data.latest.get(sub.student.id);
    if (current === undefined || sub.submittedAt.getTime() >= current.submittedAt.getTime()) {
      data.latest.set(sub.student.id, sub);
    }
  }

  if (byForm.size === 0) {
    return { sheets: [{ name: uk.export.sheetNoData, header: [uk.export.noDataMessage], rows: [] }] };
  }

  const severalForms = byForm.size > 1;
  const pending: { formTitle: string; formId: string; groupName: string; header: string[]; rows: ExportCell[][] }[] =
    [];

  for (const data of byForm.values()) {
    const columns = titlesInFirstAppearanceOrder(data.all);
    const header = [
      uk.export.columns.fullName,
      uk.export.columns.group,
      uk.export.columns.submittedAt,
      ...columns,
    ];

    const byGroup = new Map<string, { name: string; subs: ExportSubmission[] }>();
    for (const sub of data.latest.values()) {
      let group = byGroup.get(sub.group.id);
      if (group === undefined) {
        group = { name: sub.group.name, subs: [] };
        byGroup.set(sub.group.id, group);
      }
      group.subs.push(sub);
    }

    for (const group of byGroup.values()) {
      const rows = group.subs
        .sort((a, b) => ukCollator.compare(a.student.fullName, b.student.fullName))
        .map((sub) => rowOf(sub, columns));
      pending.push({ formTitle: data.form.title, formId: data.form.id, groupName: group.name, header, rows });
    }
  }

  pending.sort(
    (a, b) =>
      ukCollator.compare(a.formTitle, b.formTitle) ||
      (a.formId < b.formId ? -1 : a.formId > b.formId ? 1 : 0) ||
      ukCollator.compare(a.groupName, b.groupName),
  );

  const used = new Set<string>();
  return {
    sheets: pending.map((sheet) => ({
      name: makeSheetName(
        severalForms ? { group: sheet.groupName, formTitle: sheet.formTitle } : { group: sheet.groupName },
        used,
      ),
      header: sheet.header,
      rows: sheet.rows,
    })),
  };
}

// ---------- Data loading (design 11, "Data") ----------

/**
 * Every matched Submission with its Student, Group and Form, ordered by submittedAt, then id.
 * Unmatched Submissions and Teacher Notes are never read (Requirement 16.9). Disconnected Forms
 * are included: their stored Submissions remain part of the export.
 */
export async function loadExportInput(): Promise<ExportSubmission[]> {
  const rows = await db
    .select({
      studentId: students.id,
      fullName: students.fullName,
      groupId: groups.id,
      groupName: groups.name,
      formId: forms.id,
      formTitle: forms.title,
      submittedAt: submissions.submittedAt,
      answers: submissions.answers,
    })
    .from(submissions)
    .innerJoin(students, eq(students.id, submissions.studentId))
    .innerJoin(groups, eq(groups.id, students.groupId))
    .innerJoin(forms, eq(forms.id, submissions.formId))
    .where(isNotNull(submissions.studentId))
    .orderBy(asc(submissions.submittedAt), asc(submissions.id));

  return rows.map((row) => ({
    student: { id: row.studentId, fullName: row.fullName },
    group: { id: row.groupId, name: row.groupName },
    // A Form without a stored title has not been synced yet (Requirement 2.6).
    form: { id: row.formId, title: row.formTitle ?? uk.forms.waitingFirstSync },
    submittedAt: row.submittedAt,
    answers: row.answers,
  }));
}

// ---------- Writer (design 11, steps 4–5) ----------

const DATE_FORMAT = 'dd.mm.yyyy hh:mm';
const MIN_WIDTH = 10;
const MAX_WIDTH = 60;
/** The full-name column fits the longest complete name, up to this width; longer names wrap. */
const FULL_NAME_MAX_WIDTH = 100;
const FULL_NAME_PADDING = 2;

function cellLength(value: ExportCell): number {
  if (value === null) return 0;
  if (value instanceof Date) return DATE_FORMAT.length;
  return value.length;
}

/** Writes the workbook model as an .xlsx file. */
export async function writeWorkbook(model: WorkbookModel): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();

  for (const sheet of model.sheets) {
    const worksheet = workbook.addWorksheet(sheet.name, {
      views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }],
    });

    const headerRow = worksheet.addRow(sheet.header);
    for (const row of sheet.rows) worksheet.addRow(row);

    worksheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: sheet.header.length },
    };

    sheet.header.forEach((title, index) => {
      const maxLen = Math.max(cellLength(title), ...sheet.rows.map((row) => cellLength(row[index] ?? null)));
      worksheet.getColumn(index + 1).width =
        index === 0
          ? Math.min(FULL_NAME_MAX_WIDTH, Math.max(MIN_WIDTH, maxLen + FULL_NAME_PADDING))
          : Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, maxLen));
    });

    worksheet.eachRow((row) => {
      row.eachCell({ includeEmpty: true }, (cell) => {
        cell.alignment = { wrapText: true };
        if (cell.value instanceof Date) cell.numFmt = DATE_FORMAT;
      });
    });
    headerRow.eachCell((cell) => {
      cell.font = { bold: true };
    });
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
