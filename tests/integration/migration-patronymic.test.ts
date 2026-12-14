// Requirement 31: the patronymic migration upgrades an iteration-1 database without changing its data.
// Runs in its own temporary database with its own client, never the shared pool.
import { randomBytes } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer } from '@/lib/db/schema';
import type { IdentityConfig } from '@/lib/domain/detect';
import { readIdentity } from '@/lib/domain/identity';
import { normalizeGroup, normalizeName } from '@/lib/domain/normalize';
import { getTestDatabaseUrl } from '../setup/db';

const DRIZZLE_DIR = fileURLToPath(new URL('../../drizzle/', import.meta.url));
const DB_NAME = `td_mig_${randomBytes(6).toString('hex')}`;

let admin: pg.Client;
let client: pg.Client;
let initialDir: string;

type Row = Record<string, unknown>;

/** `row_to_json` of every row of a table, ordered by the given key columns. */
async function snapshot(table: string, orderBy: string): Promise<Row[]> {
  const { rows } = await client.query<{ row: Row }>(
    `select row_to_json(t) as row from "${table}" t order by ${orderBy}`,
  );
  return rows.map((r) => r.row);
}

/** The same rows without one column. */
function without(rows: Row[], column: string): Row[] {
  return rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== column)));
}

type FormRow = {
  id: string;
  name_mode: 'single' | 'split';
  full_name_question: string | null;
  surname_question: string | null;
  first_name_question: string | null;
  group_question: string | null;
  patronymic_question?: string | null;
};

/** The stored Identity Fields of a Form; the patronymic question is passed on when the column exists. */
function storedConfig(row: FormRow): IdentityConfig {
  const cfg = {
    nameMode: row.name_mode,
    fullNameQuestion: row.full_name_question,
    surnameQuestion: row.surname_question,
    firstNameQuestion: row.first_name_question,
    groupQuestion: row.group_question,
    ...(row.patronymic_question === undefined ? {} : { patronymicQuestion: row.patronymic_question }),
  };
  return cfg;
}

/** Identity keys of every stored Submission, read with its Form's stored config. */
async function identityKeys(): Promise<Row[]> {
  const { rows: formRows } = await client.query<FormRow>('select * from forms');
  const configs = new Map(formRows.map((row) => [row.id, storedConfig(row)]));
  const { rows } = await client.query<{ id: string; form_id: string; answers: Answer[] }>(
    'select id, form_id, answers from submissions order by id',
  );
  return rows.map((row) => {
    const read = readIdentity(row.answers, configs.get(row.form_id)!);
    return read.ok
      ? { id: row.id, nameKey: read.nameKey, groupKey: read.groupKey }
      : { id: row.id, reason: read.reason };
  });
}

/** Everything the migration must leave as it is, keyed by table. */
async function unchangedTables(): Promise<Record<string, Row[]>> {
  return {
    groups: await snapshot('groups', 'id'),
    submissions: await snapshot('submissions', 'id'),
    student_aliases: await snapshot('student_aliases', 'group_id, normalized_name'),
    group_aliases: await snapshot('group_aliases', 'normalized_name'),
    teacher_notes: await snapshot('teacher_notes', 'student_id'),
  };
}

async function runMigrator(folder: string): Promise<void> {
  await migrate(drizzle(client), { migrationsFolder: folder });
}

/** Postgres error code of a failed statement, or null when it succeeds. */
async function errorOf(statement: string, params: unknown[]): Promise<{ code?: string; constraint?: string } | null> {
  try {
    await client.query(statement, params);
    return null;
  } catch (error) {
    return error as { code?: string; constraint?: string };
  }
}

const SINGLE_FORM = '00000000-0000-4000-8000-000000000001';
const SPLIT_FORM = '00000000-0000-4000-8000-000000000002';
const GROUP_A = '00000000-0000-4000-8000-000000000011';
const GROUP_B = '00000000-0000-4000-8000-000000000012';
const STUDENT_A = '00000000-0000-4000-8000-000000000021';
const STUDENT_B = '00000000-0000-4000-8000-000000000022';

/** Iteration-1 data: both name modes, matched and Unmatched Submissions, Aliases and a Teacher Note. */
async function insertIterationOneRows(): Promise<void> {
  const groupRows: [string, string][] = [
    [GROUP_A, 'КН-21'],
    [GROUP_B, 'ІП-22'],
  ];
  for (const [id, name] of groupRows) {
    await client.query('insert into groups (id, name, normalized_name) values ($1, $2, $3)', [
      id, name, normalizeGroup(name),
    ]);
  }
  await client.query('insert into group_aliases (normalized_name, group_id, display_name) values ($1, $2, $3)', [
    normalizeGroup('КН 21 група'), GROUP_A, 'КН 21 група',
  ]);

  const studentRows: [string, string, string][] = [
    [STUDENT_A, 'Коваль Ірина', GROUP_A],
    [STUDENT_B, 'Шевченко Тарас', GROUP_B],
  ];
  for (const [id, fullName, groupId] of studentRows) {
    await client.query(
      'insert into students (id, full_name, normalized_name, group_id) values ($1, $2, $3, $4)',
      [id, fullName, normalizeName(fullName), groupId],
    );
  }
  await client.query(
    'insert into student_aliases (group_id, normalized_name, student_id, display_name) values ($1, $2, $3, $4)',
    [GROUP_A, normalizeName('Ірина Коваль'), STUDENT_A, 'Ірина Коваль'],
  );
  await client.query('insert into teacher_notes (student_id, body) values ($1, $2)', [
    STUDENT_A, 'Потребує додаткових завдань.',
  ]);

  await client.query(
    `insert into forms (id, google_form_id, editor_url, title, current_questions, name_mode,
       full_name_question, group_question, name_field_manual)
     values ($1, 'mig-single', 'https://docs.google.com/forms/d/mig-single/edit', 'Анкета',
       '["ПІБ", "Група", "Відгук"]'::jsonb, 'single', 'ПІБ', 'Група', false)`,
    [SINGLE_FORM],
  );
  await client.query(
    `insert into forms (id, google_form_id, editor_url, title, current_questions, name_mode,
       surname_question, first_name_question, group_question, name_field_manual, group_field_manual)
     values ($1, 'mig-split', 'https://docs.google.com/forms/d/mig-split/edit', 'Тест',
       '["Прізвище", "Ім''я", "По батькові", "Група"]'::jsonb, 'split', 'Прізвище', 'Ім''я', 'Група', true, true)`,
    [SPLIT_FORM],
  );

  const submissionRows: [string, string, Answer[], string | null, string | null, string | null][] = [
    ['r-single-1', SINGLE_FORM, [{ q: 'ПІБ', a: 'Коваль  Ірина' }, { q: 'Група', a: 'КН-21' }, { q: 'Відгук', a: 'Добре' }],
      STUDENT_A, 'auto', null],
    ['r-single-2', SINGLE_FORM, [{ q: 'ПІБ', a: 'Ірина Коваль' }, { q: 'Група', a: 'КН 21 група' }],
      STUDENT_A, 'manual', null],
    ['r-split-1', SPLIT_FORM,
      [{ q: 'Прізвище', a: 'Шевченко' }, { q: "Ім'я", a: 'Тарас' }, { q: 'По батькові', a: 'Григорович' },
        { q: 'Група', a: 'ІП-22' }],
      STUDENT_B, 'auto', null],
    ['r-split-2', SPLIT_FORM, [{ q: 'Прізвище', a: '' }, { q: "Ім'я", a: 'Тарас' }, { q: 'Група', a: 'ІП-22' }],
      null, null, 'identity_answer_empty'],
  ];
  for (const [responseId, formId, answers, studentId, assignment, reason] of submissionRows) {
    await client.query(
      `insert into submissions (form_id, response_id, submitted_at, answers, student_id, assignment, unmatched_reason)
       values ($1, $2, now(), $3::jsonb, $4, $5, $6)`,
      [formId, responseId, JSON.stringify(answers), studentId, assignment, reason],
    );
  }
}

let formsBefore: Row[];
let studentsBefore: Row[];
let tablesBefore: Record<string, Row[]>;
let keysBefore: Row[];

beforeAll(async () => {
  const url = new URL(getTestDatabaseUrl());
  admin = new pg.Client({ connectionString: url.toString() });
  await admin.connect();
  await admin.query(`create database "${DB_NAME}"`);

  url.pathname = `/${DB_NAME}`;
  client = new pg.Client({ connectionString: url.toString() });
  await client.connect();

  // A copy of the migrations folder as it was in iteration 1: only 0000 in the journal.
  initialDir = mkdtempSync(join(tmpdir(), 'td-mig-'));
  const journal = JSON.parse(readFileSync(join(DRIZZLE_DIR, 'meta/_journal.json'), 'utf8')) as {
    entries: { tag: string }[];
  };
  const first = journal.entries.filter((entry) => entry.tag.startsWith('0000_'));
  mkdirSync(join(initialDir, 'meta'));
  writeFileSync(join(initialDir, 'meta/_journal.json'), JSON.stringify({ ...journal, entries: first }));
  for (const { tag } of first) {
    cpSync(join(DRIZZLE_DIR, `${tag}.sql`), join(initialDir, `${tag}.sql`));
  }

  await runMigrator(initialDir);
  await insertIterationOneRows();

  formsBefore = await snapshot('forms', 'id');
  studentsBefore = await snapshot('students', 'id');
  tablesBefore = await unchangedTables();
  keysBefore = await identityKeys();

  await runMigrator(DRIZZLE_DIR);
});

afterAll(async () => {
  await client?.end();
  if (admin) {
    await admin.query(`drop database if exists "${DB_NAME}" with (force)`);
    await admin.end();
  }
  if (initialDir) rmSync(initialDir, { recursive: true, force: true });
});

describe('migration 0001_patronymic on an iteration-1 database', () => {
  it('sets every patronymic question to null and changes no other Form column (Req 31.2)', async () => {
    const formsAfter = await snapshot('forms', 'id');
    expect(formsAfter).toHaveLength(2);
    for (const row of formsAfter) expect(row.patronymic_question).toBeNull();
    expect(without(formsAfter, 'patronymic_question')).toEqual(formsBefore);
  });

  it('backfills base_full_name and keeps full_name and normalized_name (Req 31.5, 31.6)', async () => {
    const studentsAfter = await snapshot('students', 'id');
    expect(studentsAfter).toHaveLength(2);
    for (const row of studentsAfter) expect(row.base_full_name).toBe(row.full_name);
    expect(without(studentsAfter, 'base_full_name')).toEqual(studentsBefore);
  });

  it('leaves Groups, Submissions, Aliases and Teacher Notes byte-identical (Req 31.2)', async () => {
    expect(await unchangedTables()).toEqual(tablesBefore);
  });

  it('gives every stored Submission the same identity keys (Req 31.5)', async () => {
    const keysAfter = await identityKeys();
    expect(keysAfter).toEqual(keysBefore);
    expect(keysAfter.filter((k) => 'nameKey' in k)).toHaveLength(3);
  });

  it('rejects a patronymic question in single mode (Req 31.3)', async () => {
    const error = await errorOf("update forms set patronymic_question = 'По батькові' where id = $1", [
      SINGLE_FORM,
    ]);
    expect(error).toMatchObject({ code: '23514', constraint: 'forms_name_mode_columns' });
  });

  it('rejects a split-mode patronymic question without a first-name question', async () => {
    const error = await errorOf(
      "update forms set first_name_question = null, patronymic_question = 'По батькові' where id = $1",
      [SPLIT_FORM],
    );
    expect(error).toMatchObject({ code: '23514', constraint: 'forms_name_mode_columns' });
  });

  it('succeeds again without changing anything (Req 31.4)', async () => {
    const state = async () => ({
      forms: await snapshot('forms', 'id'),
      students: await snapshot('students', 'id'),
      ...(await unchangedTables()),
      migrations: (await client.query('select hash, created_at from drizzle.__drizzle_migrations order by id')).rows,
    });
    const before = await state();
    expect(before.migrations).toHaveLength(2);

    await expect(runMigrator(DRIZZLE_DIR)).resolves.toBeUndefined();

    expect(await state()).toEqual(before);
  });
});
