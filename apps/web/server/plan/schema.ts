import { z } from 'zod';
import { isValidIsoDate } from '@asserta/scheduling-engine';
const uuid = z
  .string()
  .uuid()
  .transform((v) => v.toLowerCase());
const date = z.string().refine(isValidIsoDate);
const integer = z.number().int().min(0).max(2147483647);
export const planTaskPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(4000).nullable().optional(),
    priority: z.enum(['baja', 'normal', 'alta', 'urgente']).optional(),
    status: z.enum(['pendiente', 'en_curso', 'bloqueada', 'completada']).optional(),
    progress: z.number().int().min(0).max(100).optional(),
    responsibleUserId: uuid.nullable().optional(),
    collaboratorIds: z
      .array(uuid)
      .max(1000)
      .refine((a) => new Set(a).size === a.length)
      .optional(),
    durationDays: integer.nullable().optional(),
    estimatedEffortMinutes: integer.nullable().optional(),
    scheduleMode: z.enum(['auto', 'manual']).optional(),
    fixedStart: date.nullable().optional(),
    notBefore: date.nullable().optional(),
    deadline: date.nullable().optional(),
    actualStart: date.nullable().optional(),
    actualFinish: date.nullable().optional(),
    remainingDurationDays: integer.nullable().optional(),
    remainingAsOf: date.nullable().optional(),
  })
  .strict();
const taskOperation = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('create'),
      id: uuid,
      input: planTaskPatchSchema.extend({
        kind: z.enum(['group', 'task', 'milestone']),
        name: z.string().trim().min(1).max(200),
      }),
      parentId: uuid.nullable(),
      beforeId: uuid.nullable(),
    })
    .strict(),
  z
    .object({
      type: z.literal('patch'),
      id: uuid,
      patch: planTaskPatchSchema.refine((p) => Object.keys(p).length > 0),
    })
    .strict(),
  z
    .object({
      type: z.literal('move'),
      id: uuid,
      parentId: uuid.nullable(),
      beforeId: uuid.nullable(),
    })
    .strict(),
  z.object({ type: z.literal('archive'), id: uuid, includeDescendants: z.boolean() }).strict(),
  z.object({ type: z.literal('restore'), id: uuid }).strict(),
]);
export const planChangeSchema = z
  .object({
    tasks: z.array(taskOperation).max(1000).default([]),
    dependencies: z
      .array(
        z.discriminatedUnion('type', [
          z
            .object({
              type: z.literal('put'),
              dependency: z
                .object({
                  id: uuid,
                  predecessorId: uuid,
                  successorId: uuid,
                  type: z.enum(['FS', 'SS', 'FF', 'SF']),
                  lagDays: z.number().int().min(-2147483648).max(2147483647),
                })
                .strict(),
            })
            .strict(),
          z.object({ type: z.literal('archive'), id: uuid }).strict(),
        ]),
      )
      .max(2000)
      .default([]),
    project: z
      .object({
        startDate: date.optional(),
        deadline: date.nullable().optional(),
        calendarVersionId: uuid.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export const planPreviewSchema = z
  .object({
    expectedRevision: z
      .number()
      .int()
      .min(1)
      .max(Number.MAX_SAFE_INTEGER - 1),
    change: planChangeSchema,
    clientSnapshotHash: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
  })
  .strict();
export const planCommitSchema = planPreviewSchema.omit({ clientSnapshotHash: true }).extend({
  previewToken: z.string().min(1).max(2048),
  acknowledgedConflicts: z
    .array(z.object({ dependencyId: uuid, kind: z.enum(['MANUAL', 'FACT']) }).strict())
    .max(2000),
});
export const idempotencyKeySchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_.:-]+$/);
