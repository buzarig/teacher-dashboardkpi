import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { db, pool } from '@/lib/db/client';
import { groups, syncState } from '@/lib/db/schema';
import { withIdentityLock } from '@/lib/db/tx';
import { runMigrate } from '../setup/db';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('scripts/migrate.mjs', () => {
  it('can run twice and leaves exactly one sync_state row', async () => {
    await pool.query('delete from sync_state');

    runMigrate();
    runMigrate();

    const rows = await db.select().from(syncState);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(1);
  });
});

describe('withIdentityLock', () => {
  it('serializes concurrent calls: the second starts only after the first commits', async () => {
    const events: string[] = [];
    let firstHasLock!: () => void;
    const firstStarted = new Promise<void>((resolve) => {
      firstHasLock = resolve;
    });

    const first = withIdentityLock(async (tx) => {
      events.push('first:start');
      firstHasLock();
      await tx.insert(groups).values({ name: 'Lock A', normalizedName: 'lock a' });
      await sleep(300);
      events.push('first:end');
    });

    await firstStarted;
    const second = withIdentityLock(async (tx) => {
      events.push('second:start');
      // The first transaction's row is visible, so it has committed.
      const seen = await tx.select().from(groups).where(eq(groups.normalizedName, 'lock a'));
      events.push(`second:sees-first=${seen.length}`);
    });

    await Promise.all([first, second]);
    expect(events).toEqual(['first:start', 'first:end', 'second:start', 'second:sees-first=1']);
  });

  it('rolls back its writes when the callback throws', async () => {
    await expect(
      withIdentityLock(async (tx) => {
        await tx.insert(groups).values({ name: 'Rolled back', normalizedName: 'rolled back' });
        throw new Error('fail inside the lock');
      }),
    ).rejects.toThrow('fail inside the lock');

    const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(groups);
    expect(count).toBe(0);
  });
});
