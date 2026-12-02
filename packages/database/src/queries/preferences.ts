import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Database } from '../client.ts';
import { NIL_UUID, userPreference, userViewPreference } from '../schema/index.ts';

// RF-34 / ST-23: TODA consulta de preferencias exige el userId del propio actor; no existe ninguna
// funcion que lea o escriba por id de fila sin userId (ni siquiera para platform.admin).

export async function getUserPreference(db: Database, userId: string) {
  const rows = await db.select().from(userPreference).where(eq(userPreference.userId, userId));
  return rows[0] ?? null;
}

export type UserPreferencePatch = Partial<
  Omit<typeof userPreference.$inferInsert, 'userId' | 'revision' | 'updatedAt'>
>;

export async function upsertUserPreference(
  db: Database,
  userId: string,
  patch: UserPreferencePatch,
) {
  const rows = await db
    .insert(userPreference)
    .values({ ...patch, userId })
    .onConflictDoUpdate({
      target: userPreference.userId,
      set: { ...patch, revision: sql`${userPreference.revision} + 1`, updatedAt: sql`now()` },
    })
    .returning();
  return rows[0] ?? null;
}

/** `projectId = null` selecciona las preferencias globales de vista. */
export async function getViewPreferences(db: Database, userId: string, projectId: string | null) {
  return db
    .select()
    .from(userViewPreference)
    .where(
      and(
        eq(userViewPreference.userId, userId),
        projectId === null
          ? isNull(userViewPreference.projectId)
          : eq(userViewPreference.projectId, projectId),
      ),
    );
}

export interface ViewPreferenceInput {
  projectId: string | null;
  viewKey: string;
  zoom?: string | null;
  visibleColumns?: string[] | null;
  columnOrder?: string[] | null;
}

export async function upsertViewPreference(
  db: Database,
  userId: string,
  input: ViewPreferenceInput,
) {
  const arr = (v: string[] | null | undefined) =>
    v == null
      ? sql`NULL::text[]`
      : sql`ARRAY[${sql.join(
          v.map((x) => sql`${x}`),
          sql`, `,
        )}]::text[]`;
  const result = await db.execute(sql`
    INSERT INTO user_view_preference (user_id, project_id, view_key, zoom, visible_columns, column_order)
    VALUES (${userId}, ${input.projectId}, ${input.viewKey}, ${input.zoom ?? null},
            ${arr(input.visibleColumns)}, ${arr(input.columnOrder)})
    ON CONFLICT (user_id, (coalesce(project_id, ${NIL_UUID}::uuid)), view_key) DO UPDATE
    SET zoom = EXCLUDED.zoom, visible_columns = EXCLUDED.visible_columns,
        column_order = EXCLUDED.column_order,
        revision = user_view_preference.revision + 1, updated_at = now()
    RETURNING id, revision`);
  return result.rows[0] as { id: string; revision: number } | undefined;
}
