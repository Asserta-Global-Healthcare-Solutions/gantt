/** RF-14 / ADR-008: closed audit vocabulary, without economic or free-text values. */
export const AUDIT_FIELD_KINDS = Object.freeze({
  name: 'metadata',
  code: 'metadata',
  archivedAt: 'metadata',
  sortKey: 'metadata',
  collaboratorIds: 'metadata',
  description: 'metadata',
  'comment.body': 'metadata',
  reason: 'metadata',
  displayName: 'metadata',
  upn: 'metadata',
  clientLabel: 'metadata',
  note: 'metadata',
  amount: 'economic',
  'rate.amount': 'economic',
  rateSnapshot: 'economic',
  costSnapshot: 'economic',
  'budget.amount': 'economic',
  'expense.amount': 'economic',
  status: 'status',
  approvalStatus: 'approvalStatus',
  priority: 'priority',
  visibility: 'visibility',
  role: 'role',
  userId: 'uuid',
  teamId: 'uuid',
  projectId: 'uuid',
  taskId: 'uuid',
  parentId: 'uuid',
  responsibleUserId: 'uuid',
  calendarVersionId: 'uuid',
  activeBaselineId: 'uuid',
  predecessorId: 'uuid',
  successorId: 'uuid',
  resourceId: 'uuid',
  grantId: 'uuid',
  startDate: 'date',
  deadline: 'date',
  notBefore: 'date',
  fixedStart: 'date',
  actualStart: 'date',
  actualFinish: 'date',
  remainingAsOf: 'date',
  computedStart: 'date',
  computedEndExclusive: 'date',
  progress: 'progress',
  durationDays: 'nonNegativeInteger',
  remainingDurationDays: 'nonNegativeInteger',
  estimatedEffortMinutes: 'nonNegativeInteger',
  revision: 'nonNegativeInteger',
  lagDays: 'integer',
  scheduleMode: 'scheduleMode',
  dependencyType: 'dependencyType',
  active: 'boolean',
} as const);
export type AuditField = keyof typeof AUDIT_FIELD_KINDS;
export type AuditFieldKind = (typeof AUDIT_FIELD_KINDS)[AuditField];
export const AUDIT_ENUM_VALUES = Object.freeze({
  scheduleMode: Object.freeze(['auto', 'manual']),
  dependencyType: Object.freeze(['FS', 'SS', 'FF', 'SF']),
  status: Object.freeze([
    'borrador',
    'activo',
    'en_pausa',
    'completado',
    'archivado',
    'pendiente',
    'en_curso',
    'bloqueada',
    'completada',
    'pending',
    'approved',
    'rejected',
  ]),
  approvalStatus: Object.freeze(['pending', 'approved', 'rejected']),
  priority: Object.freeze(['baja', 'normal', 'alta', 'urgente']),
  visibility: Object.freeze(['standard', 'restricted']),
  role: Object.freeze(['owner', 'manager', 'member', 'viewer']),
});
export type AuditScalar = string | number | boolean | null;
export interface AuditInputChange {
  readonly field: string;
  readonly before?: unknown;
  readonly after?: unknown;
}
export type AuditChange =
  | { readonly field: AuditField; readonly economic: true }
  | { readonly field: AuditField; readonly before?: AuditScalar; readonly after?: AuditScalar };
export interface OutboxPayload {
  readonly changedIds?: readonly string[];
  readonly revision?: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
function invalid(): never {
  throw new Error('Invalid audit data');
}
function own(record: object, key: string): boolean {
  return Object.hasOwn(record, key);
}
function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return invalid();
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return invalid();
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || !('value' in Object.getOwnPropertyDescriptor(value, key)!))
      return invalid();
  }
  return value as Record<string, unknown>;
}
function date(value: string): boolean {
  const parts = DATE.exec(value);
  if (!parts || value.length !== 10) return false;
  const year = Number(parts[1]),
    month = Number(parts[2]),
    day = Number(parts[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const maximum = month === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;
  return day <= maximum;
}
function scalar(kind: AuditFieldKind, value: unknown): AuditScalar {
  if (value === null) return null;
  if (kind in AUDIT_ENUM_VALUES && own(AUDIT_ENUM_VALUES, kind)) {
    const values: readonly string[] = AUDIT_ENUM_VALUES[kind as keyof typeof AUDIT_ENUM_VALUES];
    if (typeof value !== 'string' || !values.includes(value)) return invalid();
  } else if (kind === 'uuid') {
    if (typeof value !== 'string' || value.length !== 36 || !UUID.test(value)) return invalid();
  } else if (kind === 'date') {
    if (typeof value !== 'string' || !date(value)) return invalid();
  } else if (kind === 'boolean') {
    if (typeof value !== 'boolean') return invalid();
  } else if (kind === 'integer' || kind === 'nonNegativeInteger' || kind === 'progress') {
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      (kind !== 'integer' && value < 0) ||
      (kind === 'progress' && value > 100)
    )
      return invalid();
    return Object.is(value, -0) ? 0 : value;
  } else return invalid();
  return value as AuditScalar;
}

/** Discards all free-text and economic input values; never truncates or stringifies unsafe values. */
export function sanitizeAuditDiff(changes: unknown): AuditChange[] {
  try {
    if (!Array.isArray(changes)) return invalid();
    return Array.from(changes, (entry: unknown): AuditChange => {
      const input = record(entry);
      if (
        Reflect.ownKeys(input).some((key) => !['field', 'before', 'after'].includes(String(key))) ||
        !own(input, 'field') ||
        typeof input.field !== 'string' ||
        !own(AUDIT_FIELD_KINDS, input.field)
      )
        return invalid();
      const field = input.field as AuditField;
      const kind = AUDIT_FIELD_KINDS[field];
      if (kind === 'economic') return { field, economic: true };
      if (kind === 'metadata') return { field };
      return {
        field,
        ...(own(input, 'before') ? { before: scalar(kind, input.before) } : {}),
        ...(own(input, 'after') ? { after: scalar(kind, input.after) } : {}),
      };
    });
  } catch {
    return invalid();
  }
}

/** Invalidations contain only identifiers/revision; worker payloads need their own future contracts. */
export function sanitizeOutboxPayload(value: unknown): OutboxPayload {
  try {
    const input = record(value);
    if (Reflect.ownKeys(input).some((key) => !['changedIds', 'revision'].includes(String(key))))
      return invalid();
    const result: { changedIds?: string[]; revision?: number } = {};
    if (own(input, 'changedIds')) {
      if (
        !Array.isArray(input.changedIds) ||
        Array.from(input.changedIds).some(
          (id: unknown) => typeof id !== 'string' || id.length !== 36 || !UUID.test(id),
        )
      )
        return invalid();
      result.changedIds = [...input.changedIds] as string[];
    }
    if (own(input, 'revision')) {
      if (
        typeof input.revision !== 'number' ||
        !Number.isSafeInteger(input.revision) ||
        input.revision < 0
      )
        return invalid();
      result.revision = Object.is(input.revision, -0) ? 0 : input.revision;
    }
    return result;
  } catch {
    return invalid();
  }
}

/** Exact business domains: amount numeric(14,2), rate numeric(14,4). No float or silent rounding. */
export function normalizeEconomicValue(value: unknown, kind: 'amount' | 'rate'): string | null {
  if (kind !== 'amount' && kind !== 'rate') return invalid();
  if (value === null) return null;
  if (typeof value !== 'string') return invalid();
  const scale = kind === 'amount' ? 2 : 4;
  const maximumDigits = 14 - scale;
  const match = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?$/.exec(value);
  if (!match || match[0] !== value) return invalid();
  const whole = match[2]!;
  const fraction = match[3] ?? '';
  if (whole.length > maximumDigits || fraction.length > scale) return invalid();
  const padded = fraction.padEnd(scale, '0');
  const negative = match[1] === '-' && (whole !== '0' || /[1-9]/.test(padded));
  return `${negative ? '-' : ''}${whole}.${padded}`;
}
