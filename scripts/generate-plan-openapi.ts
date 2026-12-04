import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { planPreviewSchema, planCommitSchema } from '../apps/web/server/plan/schema.ts';
const uuid = { type: 'string', format: 'uuid' },
  hash = { type: 'string', pattern: '^[0-9a-f]{64}$' };
const responses = Object.fromEntries(
  [400, 401, 403, 404, 409, 422, 503].map((status) => [
    status,
    {
      description: (
        {
          400: 'Invalid closed-schema request or missing idempotency key',
          401: 'Invalid session',
          403: 'CSRF or operation not permitted',
          404: 'Project or task inaccessible',
          409: 'Revision, receipt or idempotency conflict',
          422: 'Domain validation or conflicts not acknowledged',
          503: 'Server configuration or infrastructure unavailable',
        } as Record<number, string>
      )[status],
      content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
    },
  ]),
);
const paths = Object.fromEntries(
  (['preview', 'commit'] as const).map((operation) => [
    '/projects/{projectId}/plan/' + operation,
    {
      post: {
        operationId: operation + 'ProjectPlan',
        summary:
          operation === 'preview'
            ? 'Compute authoritative plan without persisting a draft'
            : 'Recompute and atomically commit acknowledged plan',
        description:
          'Session actor and current project permissions are revalidated server-side. Civil dates and semantic engine rules are validated beyond JSON Schema. See docs/f0/AP-021-entrega.md and engine-contract1.1.1. No caller-supplied derived fields are accepted.',
        security: [{ session: [], csrf: [] }],
        parameters: [
          { name: 'projectId', in: 'path', required: true, schema: uuid },
          ...(operation === 'commit'
            ? [
                {
                  name: 'Idempotency-Key',
                  in: 'header',
                  required: true,
                  schema: {
                    type: 'string',
                    minLength: 1,
                    maxLength: 128,
                    pattern: '^[A-Za-z0-9_.:-]+$',
                  },
                },
              ]
            : []),
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                $ref:
                  '#/components/schemas/' +
                  (operation === 'preview' ? 'PlanPreviewRequest' : 'PlanCommitRequest'),
              },
            },
          },
        },
        responses: {
          ...responses,
          '200': {
            description: 'Authoritative result; Cache-Control:no-store and X-Correlation-Id',
            content: {
              'application/json': {
                schema: {
                  $ref:
                    '#/components/schemas/' +
                    (operation === 'preview' ? 'PlanPreviewResponse' : 'PlanCommitResponse'),
                },
              },
            },
          },
        },
      },
    },
  ]),
);
const schema = {
  openapi: '3.1.0',
  info: {
    title: 'Asserta Projects plan API',
    version: '1.0.0',
    description:
      'AP-021 / RF-07, RF-10, RNF-06. Body limit1MiB. Receipt lifetime15min; exact successful replay24h with current authorization, expired keys409 without reexecution. No production deployment.',
  },
  servers: [{ url: '/api/v1' }],
  paths,
  components: {
    securitySchemes: {
      session: { type: 'apiKey', in: 'cookie', name: '__Host-asserta_sid' },
      csrf: { type: 'apiKey', in: 'header', name: 'X-Asserta-Csrf' },
    },
    schemas: {
      PlanPreviewRequest: planPreviewSchema.toJSONSchema({ io: 'input' }),
      PlanCommitRequest: planCommitSchema.toJSONSchema({ io: 'input' }),
      PlanPreviewResponse: {
        type: 'object',
        additionalProperties: false,
        required: [
          'projectId',
          'revision',
          'calendarVersionId',
          'today',
          'input',
          'snapshot',
          'snapshotHash',
          'previewToken',
          'impact',
        ],
        properties: {
          projectId: uuid,
          revision: { type: 'integer', minimum: 1 },
          calendarVersionId: uuid,
          today: { type: 'string', format: 'date' },
          input: {
            type: 'object',
            description:
              'ProjectInput of engine-contract1.1.1, including server today and authoritative previousConflicts. Read-only response, never a commit input.',
          },
          snapshot: {
            type: 'object',
            description:
              'SchedulingPlan, stage=rollup. Includes tasks, conflicts/newConflicts, warnings, engineVersion, inputHash and projectFinishIdx. CPM remains AP-027.',
          },
          snapshotHash: hash,
          previewToken: { type: 'string', maxLength: 2048 },
          impact: {
            type: 'array',
            items: {
              type: 'object',
              description:
                'Changed task ID with before/after existence, archive state, exclusive start/end and progress; null derivatives for empty groups.',
            },
          },
        },
      },
      PlanCommitResponse: {
        type: 'object',
        additionalProperties: false,
        required: ['projectId', 'revision', 'inputHash', 'snapshotHash', 'engineVersion'],
        properties: {
          projectId: uuid,
          revision: { type: 'integer', minimum: 1 },
          inputHash: hash,
          snapshotHash: hash,
          engineVersion: { type: 'string' },
        },
      },
      Error: {
        type: 'object',
        required: ['code'],
        properties: {
          code: { type: 'string' },
          correlationId: uuid,
          details: {
            type: 'object',
            description:
              'Only safe domain errors or missing conflict tuples, without free text or server exception data.',
          },
        },
        additionalProperties: false,
      },
    },
  },
};
const path = 'docs/api/plan.openapi.json',
  text = JSON.stringify(schema, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (readFileSync(path, 'utf8') !== text) throw new Error('Plan OpenAPI drift');
} else {
  mkdirSync('docs/api', { recursive: true });
  writeFileSync(path, text);
}
