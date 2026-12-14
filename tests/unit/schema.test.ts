import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The generated initial migration must carry the constraints the data model relies on.

const DRIZZLE_DIR = fileURLToPath(new URL('../../drizzle/', import.meta.url));
const MIGRATION_FILE = readdirSync(DRIZZLE_DIR).find((name) => /^0000_.*\.sql$/.test(name));
const SQL = MIGRATION_FILE ? readFileSync(DRIZZLE_DIR + MIGRATION_FILE, 'utf8') : '';

/** The column list of one CREATE TABLE statement. */
function tableBody(table: string): string {
  const match = new RegExp(`CREATE TABLE "${table}" \\(([\\s\\S]*?)\\n\\);`).exec(SQL);
  if (!match) throw new Error(`CREATE TABLE "${table}" not found`);
  return match[1];
}

describe('initial migration', () => {
  it('exists', () => {
    expect(MIGRATION_FILE).toBeDefined();
    expect(SQL.length).toBeGreaterThan(0);
  });

  it('enforces one Submission per responseId with a unique index', () => {
    expect(SQL).toMatch(/CREATE UNIQUE INDEX "submissions_response_id_uq" ON "submissions" USING btree \("response_id"\)/);
  });

  it.each([
    ['students_identity_uq', 'students', '"group_id","normalized_name"'],
    ['groups_normalized_name_uq', 'groups', '"normalized_name"'],
    ['forms_google_form_id_uq', 'forms', '"google_form_id"'],
  ])('creates the unique index %s', (name, table, columns) => {
    expect(SQL).toContain(`CREATE UNIQUE INDEX "${name}" ON "${table}" USING btree (${columns})`);
  });

  it.each([
    ['submissions_assignment_consistent', 'submissions'],
    ['forms_name_mode_columns', 'forms'],
    ['teacher_notes_not_blank', 'teacher_notes'],
    ['sync_state_singleton', 'sync_state'],
  ])('creates the check constraint %s', (name, table) => {
    expect(tableBody(table)).toContain(`CONSTRAINT "${name}" CHECK`);
  });

  it.each([
    ['group_aliases', 'group_id', 'groups'],
    ['student_aliases', 'group_id', 'groups'],
    ['student_aliases', 'student_id', 'students'],
  ])('cascades deletes to %s.%s', (table, column, target) => {
    const fk = new RegExp(
      `ALTER TABLE "${table}" ADD CONSTRAINT "[^"]+" FOREIGN KEY \\("${column}"\\) ` +
        `REFERENCES "public"\\."${target}"\\("id"\\) ON DELETE cascade`,
    );
    expect(SQL).toMatch(fk);
  });

  it.each(['group_aliases', 'student_aliases'])('has a nullable display_name column in %s', (table) => {
    const line = tableBody(table)
      .split('\n')
      .find((l) => l.trim().startsWith('"display_name"'));
    expect(line).toBeDefined();
    expect(line).toMatch(/"display_name" text,?$/);
    expect(line).not.toContain('NOT NULL');
  });
});

// The patronymic migration adds two nullable columns, backfills the base full name and widens the
// name-mode check for the optional patronymic question (split mode only).

const PATRONYMIC_FILE = '0001_patronymic.sql';
const PATRONYMIC_PATH = DRIZZLE_DIR + PATRONYMIC_FILE;
const PATRONYMIC_SQL = existsSync(PATRONYMIC_PATH) ? readFileSync(PATRONYMIC_PATH, 'utf8') : '';

/** The CHECK expression of the re-added forms_name_mode_columns constraint, whitespace collapsed. */
function nameModeCheck(): string {
  const match = /ADD CONSTRAINT "forms_name_mode_columns" CHECK \(([\s\S]*)\);/.exec(PATRONYMIC_SQL);
  if (!match) throw new Error('re-added forms_name_mode_columns not found');
  return match[1].replace(/\s+/g, ' ');
}

/** One branch of the check: the text from its name_mode comparison up to the next branch. */
function modeBranch(mode: 'single' | 'split'): string {
  const check = nameModeCheck();
  const start = check.indexOf(`"forms"."name_mode" = '${mode}'`);
  if (start === -1) throw new Error(`${mode} branch not found`);
  const rest = check.slice(start);
  const end = rest.indexOf(' or ("forms"."name_mode"');
  return end === -1 ? rest : rest.slice(0, end);
}

describe(`migration ${PATRONYMIC_FILE}`, () => {
  it('exists', () => {
    expect(existsSync(PATRONYMIC_PATH)).toBe(true);
    expect(PATRONYMIC_SQL.length).toBeGreaterThan(0);
  });

  it.each([
    ['forms', 'patronymic_question'],
    ['students', 'base_full_name'],
  ])('adds the nullable column %s.%s', (table, column) => {
    const statement = PATRONYMIC_SQL.split('--> statement-breakpoint').find((s) =>
      s.includes(`ALTER TABLE "${table}" ADD COLUMN "${column}"`),
    );
    expect(statement).toBeDefined();
    expect(statement).toContain(`ADD COLUMN "${column}" text;`);
    expect(statement).not.toContain('NOT NULL');
  });

  it('backfills the base full name from the full name', () => {
    expect(PATRONYMIC_SQL).toContain(
      'UPDATE "students" SET "base_full_name" = "full_name" WHERE "base_full_name" IS NULL;',
    );
  });

  it('drops and re-adds forms_name_mode_columns', () => {
    expect(PATRONYMIC_SQL).toContain('ALTER TABLE "forms" DROP CONSTRAINT "forms_name_mode_columns";');
    expect(PATRONYMIC_SQL).toContain('ALTER TABLE "forms" ADD CONSTRAINT "forms_name_mode_columns" CHECK');
  });

  it('forbids a patronymic question in single mode', () => {
    expect(modeBranch('single')).toContain('"forms"."patronymic_question" is null');
  });

  it('allows a patronymic question in split mode only with surname and first name', () => {
    expect(modeBranch('split')).toContain(
      '("forms"."patronymic_question" is null or ("forms"."surname_question" is not null ' +
        'and "forms"."first_name_question" is not null))',
    );
  });
});
