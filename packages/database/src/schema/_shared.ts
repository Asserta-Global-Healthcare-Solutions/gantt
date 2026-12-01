import { sql, type SQL } from 'drizzle-orm';
import { customType, timestamp } from 'drizzle-orm/pg-core';

/** Catalogos cerrados del modelo de datos v1.1 (docs/05-MODELO-DATOS.md). Una sola fuente. */
export const CAPABILITIES = [
  'platform.admin',
  'project.create',
  'project.read',
  'portfolio.read',
  'resource.capacity.read',
  'financial.read',
  'financial.write',
  'project.export',
  'audit.read',
  'integration.manage',
  'time.approve',
  'membership.manage',
] as const;
export const SCOPE_TYPES = ['org', 'team', 'project'] as const;
export const PRINCIPAL_TYPES = ['user', 'team'] as const;
export const GRANT_ORIGINS = ['standard', 'break_glass'] as const;
export const PROJECT_STATUSES = [
  'borrador',
  'activo',
  'en_pausa',
  'completado',
  'archivado',
] as const;
export const VISIBILITIES = ['standard', 'restricted'] as const;
export const PROJECT_ROLES = ['owner', 'manager', 'member', 'viewer'] as const;
export const MEMBER_ORIGINS = [
  'project_creation',
  'membership_grant',
  'ownership_transfer',
] as const;
export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'] as const;
export const REQUEST_STATUSES = ['pending', 'approved', 'denied', 'cancelled', 'expired'] as const;
export const TASK_KINDS = ['group', 'task', 'milestone'] as const;
export const TASK_STATUSES = ['pendiente', 'en_curso', 'bloqueada', 'completada'] as const;
export const TASK_PRIORITIES = ['baja', 'normal', 'alta', 'urgente'] as const;
export const SCHEDULE_MODES = ['auto', 'manual'] as const;
export const DEPENDENCY_TYPES = ['FS', 'SS', 'FF', 'SF'] as const;
export const CONFLICT_KINDS = ['MANUAL', 'FACT'] as const;
export const AUDIT_OUTCOMES = ['ALLOW', 'DENY', 'ERROR'] as const;
export const ACTOR_TYPES = ['user', 'system', 'job'] as const;
export const OUTBOX_STATUSES = ['pending', 'done', 'dead'] as const;
export const THEMES = ['light', 'dark'] as const;
export const DENSITIES = ['estandar', 'compacta'] as const;
export const ZOOMS = ['dia', 'semana', 'mes', 'anio'] as const;
export const PANEL_MODES = ['dock', 'float', 'closed'] as const;
export const VIEW_KEYS = [
  'gantt',
  'table',
  'board',
  'home',
  'projects',
  'portfolio',
  'resources',
  'timesheets',
] as const;

/** UUID nulo usado en la unicidad de user_view_preference cuando projectId es NULL. */
export const NIL_UUID = '00000000-0000-0000-0000-000000000000';

/** Fragmento CHECK `"col" IN ('a','b')` a partir de un catalogo cerrado (valores no controlados por usuarios). */
export function oneOf(column: string, values: readonly string[]): SQL {
  return sql.raw(`"${column}" IN (${values.map((v) => `'${v}'`).join(', ')})`);
}

/** Identificador de transaccion de 64 bits (PostgreSQL 13+): `project.created_xid`. */
export const xid8 = customType<{ data: string }>({
  dataType() {
    return 'xid8';
  },
});

/** Marca temporal UTC generada en servidor (docs/05, cabecera). */
export const tstz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
