import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { CalendarSnapshotInput, CalendarValidator } from '@asserta/contracts';
import type { Database } from '../client.ts';
import {
  calendar,
  calendarVersion,
  calendarException,
  organization,
  user,
} from '../schema/index.ts';
import { loadAuthorizationSnapshot } from './authorization-snapshot.ts';
import { appendMutationEvidence, recordFailedEvidence } from './mutation-evidence.ts';
import type { AdministrationContext, AdministrationPolicy } from './administration.ts';

export class CalendarError extends Error {
  constructor(
    public readonly status: 400 | 403 | 404 | 409,
    public readonly code: string,
  ) {
    super(code);
    this.name = 'CalendarError';
  }
}
export function createCalendarService(
  db: Database,
  context: AdministrationContext,
  clock: () => number,
  administrators: AdministrationPolicy,
  validator: CalendarValidator,
) {
  const { orgId, actorId, correlationId } = Object.freeze({ ...context });
  type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
  async function run<T>(operation: (tx: Tx) => Promise<T>): Promise<T> {
    return db
      .transaction(async (tx) => {
        const org = (
          await tx
            .select({ id: organization.id })
            .from(organization)
            .where(eq(organization.id, orgId))
            .for('update')
        )[0];
        // Graph deactivation locks the identity without the organization lock.
        // Hold both until publication completes and authorize after any wait.
        await tx
          .select({ id: user.id })
          .from(user)
          .where(and(eq(user.id, actorId), eq(user.orgId, orgId)))
          .for('update');
        const now = clock();
        if (
          !org ||
          !Number.isSafeInteger(now) ||
          !administrators(await loadAuthorizationSnapshot(tx, orgId), orgId, now).has(actorId)
        )
          throw new CalendarError(403, 'FORBIDDEN');
        await tx.execute(sql`select set_config('app.actor_id', ${actorId}, true)`);
        return operation(tx);
      })
      .catch(async (error: unknown) => {
        const cause = error instanceof Error ? error.cause : null;
        if (
          typeof cause === 'object' &&
          cause !== null &&
          'code' in cause &&
          cause.code === '23505' &&
          'constraint' in cause &&
          cause.constraint === 'calendar_org_name_uq'
        )
          error = new CalendarError(409, 'CALENDAR_NAME_CONFLICT');
        await recordFailedEvidence(
          db,
          { orgId, actor: { type: 'user', userId: actorId }, correlationId },
          {
            action:
              error instanceof CalendarError ? 'admin.calendar.denied' : 'admin.calendar.failed',
            targetType: 'organization',
            targetId: orgId,
          },
          error instanceof CalendarError ? 'DENY' : 'ERROR',
        );
        throw error;
      });
  }
  async function find(tx: Tx, id: string) {
    const row = (
      await tx
        .select({ id: calendar.id, name: calendar.name })
        .from(calendar)
        .where(and(eq(calendar.id, id), eq(calendar.orgId, orgId)))
    )[0];
    if (!row) throw new CalendarError(404, 'NOT_FOUND');
    return row;
  }
  async function insert(tx: Tx, calendarId: string, version: number, input: CalendarSnapshotInput) {
    const row = (
      await tx
        .insert(calendarVersion)
        .values({
          calendarId,
          version,
          timezone: input.timezone,
          weekdayMinutes: input.weekdayMinutes,
          createdBy: actorId,
        })
        .returning({ id: calendarVersion.id, version: calendarVersion.version })
    )[0]!;
    if (input.exceptions.length)
      await tx.insert(calendarException).values(
        input.exceptions.map((e) => ({
          ...e,
          calendarVersionId: row.id,
        })),
      );
    await appendMutationEvidence(
      tx,
      { orgId, actor: { type: 'user', userId: actorId }, correlationId },
      {
        action: 'admin.calendar.version_created',
        targetType: 'calendar_version',
        targetId: row.id,
        payload: { changedIds: [calendarId, row.id] },
      },
    );
    return { calendarId, ...row };
  }
  return {
    list: () =>
      run((tx) =>
        tx
          .select({ id: calendar.id, name: calendar.name })
          .from(calendar)
          .where(eq(calendar.orgId, orgId))
          .orderBy(asc(calendar.name), asc(calendar.id)),
      ),
    get: (id: string) =>
      run(async (tx) => {
        const row = await find(tx, id);
        const versions = await tx
          .select({
            id: calendarVersion.id,
            version: calendarVersion.version,
            timezone: calendarVersion.timezone,
            weekdayMinutes: calendarVersion.weekdayMinutes,
            createdBy: calendarVersion.createdBy,
            createdAt: calendarVersion.createdAt,
          })
          .from(calendarVersion)
          .where(eq(calendarVersion.calendarId, id))
          .orderBy(desc(calendarVersion.version));
        return { ...row, versions };
      }),
    getVersion: (id: string, versionId: string) =>
      run(async (tx) => {
        await find(tx, id);
        const row = (
          await tx
            .select({
              id: calendarVersion.id,
              version: calendarVersion.version,
              timezone: calendarVersion.timezone,
              weekdayMinutes: calendarVersion.weekdayMinutes,
              createdBy: calendarVersion.createdBy,
              createdAt: calendarVersion.createdAt,
            })
            .from(calendarVersion)
            .where(and(eq(calendarVersion.id, versionId), eq(calendarVersion.calendarId, id)))
        )[0];
        if (!row) throw new CalendarError(404, 'NOT_FOUND');
        const exceptions = await tx
          .select({
            date: calendarException.date,
            availableMinutes: calendarException.availableMinutes,
            reasonCode: calendarException.reasonCode,
          })
          .from(calendarException)
          .where(eq(calendarException.calendarVersionId, versionId))
          .orderBy(asc(calendarException.date));
        return { calendarId: id, ...row, exceptions };
      }),
    create: (input: unknown) =>
      run(async (tx) => {
        const parsed = validator.create(input);
        const row = (
          await tx
            .insert(calendar)
            .values({ orgId, name: parsed.name })
            .returning({ id: calendar.id })
        )[0]!;
        return insert(tx, row.id, 1, parsed);
      }),
    publish: (id: string, input: unknown) =>
      run(async (tx) => {
        await find(tx, id);
        const parsed = validator.publish(input);
        const latest = (
          await tx
            .select({ version: calendarVersion.version })
            .from(calendarVersion)
            .where(eq(calendarVersion.calendarId, id))
            .orderBy(desc(calendarVersion.version))
            .limit(1)
        )[0];
        if (!latest || latest.version !== parsed.expectedVersion || latest.version >= 2147483647)
          throw new CalendarError(409, 'VERSION_CONFLICT');
        return insert(tx, id, latest.version + 1, parsed);
      }),
  };
}
