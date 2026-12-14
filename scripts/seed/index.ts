// `npm run seed`: replaces the previous seed data with the demo dataset.
// Never run by the build, postinstall or CI.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import type { submissions as SubmissionsTable } from '@/lib/db/schema';
import type { IdentityConfig } from '@/lib/domain/detect';
import { Q, SEED_DATA } from './data';
import { generateSeedSubmissions } from './generate';

export type SeedSummary = {
  groups: number;
  students: number;
  submissions: number;
  unmatched: number;
  teacherNotes: number;
};

type NewSubmission = typeof SubmissionsTable.$inferInsert;

const CONFIG: IdentityConfig = {
  nameMode: 'single',
  fullNameQuestion: SEED_DATA.form.fullNameQuestion,
  surnameQuestion: null,
  firstNameQuestion: null,
  groupQuestion: SEED_DATA.form.groupQuestion,
};

/**
 * Deletes the previous seed data and inserts a fresh copy, in one transaction under the identity
 * lock. Non-seed rows are kept, and so are seed Students and Groups that real Submissions use.
 * App modules are imported lazily so the CLI can set DATABASE_URL before the pool is created.
 */
export async function reseed(): Promise<SeedSummary> {
  const [{ withIdentityLock }, schema, { readIdentity }, { IdentityResolver }, { and, count, eq, isNull, sql }] =
    await Promise.all([
      import('@/lib/db/tx'),
      import('@/lib/db/schema'),
      import('@/lib/domain/identity'),
      import('@/lib/services/matching'),
      import('drizzle-orm'),
    ]);
  const { forms, groups, students, submissions, teacherNotes } = schema;

  return withIdentityLock(async (tx) => {
    // 1–4. Remove the previous seed data.
    await tx.delete(submissions).where(eq(submissions.isSeed, true));
    await tx.execute(sql`
      delete from students st
      where st.is_seed and not exists (select 1 from submissions s where s.student_id = st.id)
    `);
    await tx.execute(sql`
      delete from groups g
      where g.is_seed and not exists (select 1 from students st where st.group_id = g.id)
    `);
    await tx.delete(forms).where(eq(forms.isSeed, true));

    // 5. Insert the fresh seed data.
    const [form] = await tx
      .insert(forms)
      .values({
        googleFormId: SEED_DATA.form.googleFormId,
        editorUrl: SEED_DATA.form.editorUrl,
        title: SEED_DATA.form.title,
        connected: false,
        disconnectedAt: sql`now()`,
        currentQuestions: SEED_DATA.questionsLate,
        nameMode: CONFIG.nameMode,
        fullNameQuestion: CONFIG.fullNameQuestion,
        groupQuestion: CONFIG.groupQuestion,
        nameFieldManual: true,
        groupFieldManual: true,
        isSeed: true,
      })
      .returning({ id: forms.id });

    const resolver = new IdentityResolver(tx);
    const rows: NewSubmission[] = [];
    for (const item of generateSeedSubmissions(SEED_DATA)) {
      const identity = readIdentity(item.answers, CONFIG);
      const assignment = identity.ok
        ? {
            studentId: (await resolver.resolveStudent(identity, { isSeed: true })).studentId,
            assignment: 'auto' as const,
            unmatchedReason: null,
          }
        : { studentId: null, assignment: null, unmatchedReason: identity.reason };
      rows.push({ formId: form.id, ...item, ...assignment, isSeed: true });
    }
    await tx.insert(submissions).values(rows);

    const notes = [];
    for (const note of SEED_DATA.teacherNotes) {
      const identity = readIdentity(
        [
          { q: Q.fullName, a: note.student.fullName },
          { q: Q.group, a: note.student.group },
        ],
        CONFIG,
      );
      if (!identity.ok) throw new Error('A seed Teacher Note names an unreadable identity.');
      const { studentId, created } = await resolver.resolveStudent(identity, { isSeed: true });
      if (created) throw new Error('A seed Teacher Note names a Student without seed Submissions.');
      notes.push({ studentId, body: note.body });
    }
    // A seed Student kept from an earlier run (it has real Submissions) keeps its current note.
    const insertedNotes = await tx
      .insert(teacherNotes)
      .values(notes)
      .onConflictDoNothing()
      .returning({ studentId: teacherNotes.studentId });

    const countOf = async (query: Promise<{ n: number }[]>) => (await query)[0]?.n ?? 0;
    return {
      groups: await countOf(tx.select({ n: count() }).from(groups).where(eq(groups.isSeed, true))),
      students: await countOf(tx.select({ n: count() }).from(students).where(eq(students.isSeed, true))),
      submissions: await countOf(tx.select({ n: count() }).from(submissions).where(eq(submissions.isSeed, true))),
      unmatched: await countOf(
        tx
          .select({ n: count() })
          .from(submissions)
          .where(and(eq(submissions.isSeed, true), isNull(submissions.studentId))),
      ),
      teacherNotes: insertedNotes.length,
    };
  });
}

/** Host of a connection string, without credentials. */
function hostOf(url: string): string {
  try {
    return new URL(url).host || '(unknown)';
  } catch {
    return '(unknown)';
  }
}

async function confirm(question: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await rl.question(question)).trim());
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const envFile = path.resolve('.env.local');
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) {
    console.error('seed: DATABASE_URL_UNPOOLED or DATABASE_URL must be set (for example in .env.local).');
    process.exit(1);
  }
  // Set before the app modules are imported: the pool reads it when its module loads.
  process.env.DATABASE_URL = url;

  console.log(`Target database host: ${hostOf(url)}`);
  if (!process.argv.includes('--yes') && !(await confirm('Replace the seed data in this database? [y/N] '))) {
    console.log('Aborted; nothing was changed.');
    return;
  }

  const { pool } = await import('@/lib/db/client');
  try {
    const summary = await reseed();
    console.log(
      `Seed data replaced: ${summary.groups} Groups, ${summary.students} Students, ` +
        `${summary.submissions} Submissions (${summary.unmatched} Unmatched), ` +
        `${summary.teacherNotes} Teacher Notes.`,
    );
  } finally {
    await pool.end();
  }
}

if (path.resolve(process.argv[1] ?? '').endsWith(path.join('scripts', 'seed', 'index.ts'))) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
