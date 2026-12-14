// Shared checks of database invariants for integration tests.
import { sql } from 'drizzle-orm';
import { expect } from 'vitest';
import type { db as Db } from '@/lib/db/client';

/**
 * Requirement 9.7: no Student's own (group_id, normalized_name) equals a Student Alias key, and no
 * Group's own normalized_name equals a Group Alias key. Fails the calling test otherwise.
 */
export async function assertAliasInvariant(db: typeof Db): Promise<void> {
  const studentClashes = await db.execute(sql`
    select s.id, s.group_id, s.normalized_name
    from students s
    join student_aliases a on a.group_id = s.group_id and a.normalized_name = s.normalized_name
  `);
  const groupClashes = await db.execute(sql`
    select g.id, g.normalized_name
    from groups g
    join group_aliases a on a.normalized_name = g.normalized_name
  `);

  expect(studentClashes.rows, 'Students whose own identity equals a Student Alias').toEqual([]);
  expect(groupClashes.rows, 'Groups whose own name equals a Group Alias').toEqual([]);
}
