import { asc, count, desc, eq, isNull, max } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db/client';
import {
  type Answer,
  forms,
  groups,
  studentAliases,
  students,
  submissions,
  syncErrors,
  syncState,
  teacherNotes,
} from '@/lib/db/schema';
import { ukCollator } from '@/lib/domain/normalize';
import type { StudentListRow } from '@/lib/domain/studentList';

export type ShellData = {
  lastSuccessAt: Date | null;
  unmatchedCount: number;
  hasFormErrors: boolean;
};

export async function getShellData(): Promise<ShellData> {
  const [stateRows, unmatchedRows, errorRows] = await Promise.all([
    db
      .select({ lastSuccessAt: syncState.lastSuccessAt })
      .from(syncState)
      .where(eq(syncState.id, 1)),
    db.select({ n: count() }).from(submissions).where(isNull(submissions.studentId)),
    db
      .select({ formId: syncErrors.formId })
      .from(syncErrors)
      .innerJoin(forms, eq(forms.id, syncErrors.formId))
      .where(eq(forms.connected, true))
      .limit(1),
  ]);

  return {
    lastSuccessAt: stateRows[0]?.lastSuccessAt ?? null,
    unmatchedCount: unmatchedRows[0]?.n ?? 0,
    hasFormErrors: errorRows.length > 0,
  };
}

export async function listStudentsForList(): Promise<StudentListRow[]> {
  return db
    .select({
      id: students.id,
      fullName: students.fullName,
      groupId: students.groupId,
      groupName: groups.name,
      submissionCount: count(submissions.id),
      latestSubmittedAt: max(submissions.submittedAt),
    })
    .from(students)
    .innerJoin(groups, eq(groups.id, students.groupId))
    .leftJoin(submissions, eq(submissions.studentId, students.id))
    .groupBy(students.id, groups.id);
}

export async function listGroupsForFilter(): Promise<{ id: string; name: string }[]> {
  const rows = await db.select({ id: groups.id, name: groups.name }).from(groups);
  return rows.sort((a, b) => ukCollator.compare(a.name, b.name));
}

export type DossierSubmission = { id: string; submittedAt: Date; answers: Answer[] };

export type DossierSection = {
  formId: string;
  formTitle: string | null;
  connected: boolean;
  submissions: DossierSubmission[];
};

export type Dossier = {
  student: { id: string; fullName: string; groupId: string };
  groupName: string;
  aliases: { name: string; groupName: string }[];
  teacherNote: string | null;
  sections: DossierSection[];
};

export async function getDossier(studentId: string): Promise<Dossier | null> {
  if (!z.uuid().safeParse(studentId).success) return null;

  const [studentRows, aliasRows, noteRows, submissionRows] = await Promise.all([
    db
      .select({
        id: students.id,
        fullName: students.fullName,
        groupId: students.groupId,
        groupName: groups.name,
      })
      .from(students)
      .innerJoin(groups, eq(groups.id, students.groupId))
      .where(eq(students.id, studentId)),
    db
      .select({
        displayName: studentAliases.displayName,
        normalizedName: studentAliases.normalizedName,
        groupName: groups.name,
      })
      .from(studentAliases)
      .innerJoin(groups, eq(groups.id, studentAliases.groupId))
      .where(eq(studentAliases.studentId, studentId))
      .orderBy(asc(studentAliases.createdAt)),
    db
      .select({ body: teacherNotes.body })
      .from(teacherNotes)
      .where(eq(teacherNotes.studentId, studentId)),
    db
      .select({
        id: submissions.id,
        submittedAt: submissions.submittedAt,
        answers: submissions.answers,
        formId: forms.id,
        formTitle: forms.title,
        connected: forms.connected,
      })
      .from(submissions)
      .innerJoin(forms, eq(forms.id, submissions.formId))
      .where(eq(submissions.studentId, studentId))
      .orderBy(desc(submissions.submittedAt), desc(submissions.receivedAt)),
  ]);

  const student = studentRows[0];
  if (student === undefined) return null;

  const sections = new Map<string, DossierSection>();
  for (const row of submissionRows) {
    let section = sections.get(row.formId);
    if (section === undefined) {
      section = {
        formId: row.formId,
        formTitle: row.formTitle,
        connected: row.connected,
        submissions: [],
      };
      sections.set(row.formId, section);
    }
    section.submissions.push({ id: row.id, submittedAt: row.submittedAt, answers: row.answers });
  }

  return {
    student: { id: student.id, fullName: student.fullName, groupId: student.groupId },
    groupName: student.groupName,
    aliases: aliasRows.map((alias) => ({
      name: alias.displayName ?? alias.normalizedName,
      groupName: alias.groupName,
    })),
    teacherNote: noteRows[0]?.body ?? null,
    sections: [...sections.values()],
  };
}
