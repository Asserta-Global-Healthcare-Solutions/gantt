# Plan de preparación F1 — `AP-007` y `AP-008` (Plan Mode)

| Campo | Valor |
|---|---|
| Estado | **Plan listo — NO implementado hasta aprobación explícita del Gate F0** |
| Fecha | 2026-11-27 |
| Precedencia | Gate F0 aprobado → `AP-007` (`feat/AP-007-monorepo-ci`) → `AP-008` (`feat/AP-008-postgres-drizzle`) |
| ADRs aplicables | `ADR-001`, `ADR-002`, `ADR-003`, `ADR-004`, `ADR-008`, `ADR-009`, `ADR-010` |

---

## 1. Plan de `AP-007` — Inicializar monorepo, convenciones y CI/CD

### Objetivo y requisitos
Crear la base ejecutable del monorepo `pnpm` sobre **Next.js 16 + React 19 + TypeScript strict** con verificación automática de arquitectura, licencias, SBOM, SCA y secretos en cada PR (`RNF-10`, `RNF-12`, `ST-20`).

### Estructura definitiva del monorepo
```text
.
├── apps/
│   ├── web/                          # Next.js 16.4.6 App Router (UI C · Asserta + BFF /api/v1)
│   │   ├── app/                      # Rutas App Router + /api/v1/healthz y /readyz
│   │   ├── components/
│   │   ├── server/                   # Servicios de aplicación (sin mutaciones por Server Actions)
│   │   └── public/
│   └── worker/                       # Proceso Node separado (pg-boss, outbox, export, conectores)
│       └── src/
├── packages/
│   ├── contracts/src/                # Esquemas Zod .strict() compartidos y tipos OpenAPI
│   ├── domain/src/                   # Reglas puras (projects, tasks, resources, time, costs, templates, preferences)
│   ├── scheduling-engine/src/        # Motor puro isomórfico (0 deps Node/DOM/ORM/Temporal)
│   ├── authorization/src/            # Evaluador deny-by-default con alcance org/team/project
│   ├── database/                     # Esquemas Drizzle, migraciones SQL, queries y seeds (AP-008)
│   ├── integrations/src/             # Adaptadores aislados (graph, teams, jira)
│   ├── ui/src/                       # Tokens C · Asserta + Tailwind v4 + componentes accesibles
│   └── gantt-adapter/src/            # Renderizador propio virtualizado (ADR-002)
├── tests/
│   ├── architecture/                 # Reglas de límites de importación y no-Server-Actions
│   ├── fixtures/                     # Reutiliza/enlaza docs/f0/fixtures/engine/
│   ├── integration/
│   ├── e2e/
│   ├── security/
│   └── performance/
├── infrastructure/
│   └── docker/                       # docker-compose.yml (PostgreSQL 16/17 local) + init-roles.sql
├── .github/workflows/ci.yml          # Pipeline PR fijado por SHA
├── pnpm-workspace.yaml
├── package.json                      # packageManager fijado + scripts raíz
├── tsconfig.base.json
├── eslint.config.mjs
├── .env.example                      # Solo nombres de variables, nunca valores/secretos
└── THIRD_PARTY_NOTICES.md            # Atribución de licencias (incl. tratamiento LGPL @img/sharp)
```

### Dependencias iniciales fijadas (verificadas 2026-11-27, regla madurez ≥ 14 días salvo CVE)
- **Base:** `node >= 24.x`, `pnpm@12.x`, `typescript@5.8.3` (Apache-2.0), `next@16.4.6` (MIT), `react@19.3.1` (MIT), `react-dom@19.3.1` (MIT), `zod@4.6.7` (MIT), `tailwindcss@4.3.5` (MIT), `pino@10.4.0` (MIT).
- **Calidad y pruebas:** `vitest` (versión parcheada con ≥ 14 días al abrir `AP-007`), `eslint` + `eslint-plugin-boundaries`, `prettier`, `playwright@1.65.1` (Apache-2.0, en F2/E2E), herramienta SBOM CycloneDX + verificador de licencias en `scripts/check-licenses.mjs`.
- **Tratamiento `@img/sharp` (`ADR-001`):** `next.config.ts` configura `images: { unoptimized: true }`, `poweredByHeader: false` y cabeceras de seguridad base; `scripts/check-licenses.mjs` falla en CI ante `GPL`/`AGPL`/comercial y exige entrada documentada en `THIRD_PARTY_NOTICES.md` para cualquier dependencia `LGPL`/`MPL`.
- **Fuentes e iconos locales:** `@fontsource-variable/inter-tight`, `@fontsource-variable/jetbrains-mono` (OFL-1.1) y `lucide-react` (ISC), sin CDN.

### Comandos raíz estandarizados
| Comando | Finalidad |
|---|---|
| `pnpm dev` | Arranca `apps/web` y `apps/worker` en local (con PostgreSQL vía Docker Compose) |
| `pnpm lint` | ESLint + reglas de límites de paquetes + formato |
| `pnpm typecheck` | `tsc --noEmit` en todos los paquetes del workspace |
| `pnpm test` | Tests unitarios + tests de arquitectura (`vitest run`) |
| `pnpm test:integration` | Tests de integración contra PostgreSQL real |
| `pnpm test:e2e` | Suite Playwright + `axe-core` (a partir de F1/F2) |
| `pnpm test:security` | Casos `ST-01..23` aplicables por fase |
| `pnpm test:performance` | Benchmarks reproducibles `RNF-03` / `ADR-002` (F2/F6) |
| `pnpm build` | Build de producción de todos los paquetes y apps |
| `pnpm db:generate` / `pnpm db:migrate` / `pnpm db:seed` | Generación, migración y semillas sintéticas Drizzle (`AP-008`) |
| `pnpm license:check` | Auditoría de licencias directas y transitivas + verificación de `THIRD_PARTY_NOTICES.md` |

### CI/CD (`.github/workflows/ci.yml`)
- Todas las GitHub Actions fijadas por **SHA completo de 40 caracteres** (nunca `@v4` mutable) y `permissions: contents: read`.
- Jobs paralelos en cada PR:
  1. `quality`: `pnpm install --frozen-lockfile` → `pnpm lint` → `pnpm typecheck` → `pnpm test` → `pnpm build`.
  2. `supply-chain`: `pnpm audit --audit-level=high`, `pnpm license:check`, generación de artefacto SBOM CycloneDX y escaneo de secretos (`gitleaks` fijado por SHA, `ST-20`).
  3. `integration` (habilitado en `AP-008`): servicio `postgres:16-alpine` efímero → `pnpm db:migrate` → `pnpm db:seed` → `pnpm test:integration`.

### Convenciones de código e invariantes
- TypeScript `strict: true`, `noUncheckedIndexedAccess: true`, ESM puro, Conventional Commits (`feat(AP-xxx): ...`).
- Tests de arquitectura fallan el build si: (a) `packages/scheduling-engine` importa `node:*`, `react`, `next`, `pg`, `drizzle-orm`, `Temporal` o `Date.now`; (b) `apps/web` define `'use server'` para mutaciones; (c) `packages/domain` importa `apps/*` o `packages/database`.
- `poc/` queda fuera de `pnpm-workspace.yaml` para no contaminar el lockfile de producción.

### Fuera de alcance en `AP-007`
Esquema de BD y migraciones (`AP-008`), autenticación Entra (`AP-009`), lógica del motor (`AP-016`), despliegue a entornos corporativos (`AP-058`).

---

## 2. Plan de `AP-008` — Base PostgreSQL, Drizzle y migraciones

### Objetivo y requisitos
Configurar PostgreSQL 16/17 local y de CI, roles de mínimo privilegio, esquema inicial Drizzle v1.1 con constraints duras, migraciones reproducibles (desde vacío y upgrade) y semillas sintéticas (`RNF-11`, `RF-03`, `RF-04`, `RF-13`, `RF-14`, `RF-34`, `ST-04`, `ST-13`).

### Archivos previstos (`feat/AP-008-postgres-drizzle`)
- `infrastructure/docker/docker-compose.yml`: PostgreSQL 16/17 con volumen local, healthcheck `pg_isready`, puerto solo en `127.0.0.1:5432` y script de inicialización `init-roles.sql`.
- `infrastructure/docker/init-roles.sql`: crea 3 roles separados en BD:
  - `asserta_migrator`: ejecuta DDL/migraciones únicamente durante despliegue o CI (nunca usado por la app en runtime).
  - `asserta_app`: mínimo privilegio (`SELECT`, `INSERT`, `UPDATE`, `DELETE` en tablas operativas; **solo `SELECT` e `INSERT` en `audit_event`** — `UPDATE` y `DELETE` explícitamente revocados, `ST-13`; sin permisos DDL).
  - `asserta_purge`: rol separado inactivo en runtime para purgas aprobadas y auditadas por DPD/Seguridad.
- `packages/database/`:
  - `drizzle.config.ts` (versiones fijadas: `drizzle-orm@0.45.4`, `drizzle-kit@0.31.11`, `pg@8.23.1`).
  - `src/schema/`: módulos por agregado (`identity.ts`, `authorization.ts`, `projects.ts`, `tasks.ts`, `calendars.ts`, `audit-outbox.ts`, `preferences.ts`).
  - `migrations/0000_init.sql` (+ `0001_constraints_and_roles.sql`): migración SQL explícita con:
    - `organization`, `user` (`UNIQUE(tid, oid)`), `session` (`idHash PK`, índice `(userId, revokedAt)`), `team`, `team_member`.
    - `access_grant` con **`CHECK (principal_type <> 'user' OR principal_id <> granted_by)`** (anti-autoasignación en BD, `ST-04`).
    - `access_request` con **`CHECK (approver_id <> requester_id)`** (break-glass).
    - `project` (`visibility`, `revision`), `project_member` (`UNIQUE(projectId, userId)`).
    - `calendar`, `calendar_version` (inmutable sin `validFrom`), `calendar_exception`.
    - `task` (`responsibleUserId`, `estimatedEffortMinutes`, `sortKey`, `remainingDurationDays`, `remainingAsOf`, sin `requestedStart`, FK compuesta `(parentId, projectId)`), `task_collaborator`, `task_dependency` (FK compuestas, `UNIQUE(predecessorId, successorId, type)`, `CHECK(predecessorId <> successorId)`), `schedule_conflict`.
    - `user_preference` (`schemaVersion`, checks `panelWidthPx BETWEEN 300 AND 560`, `taskColWidthPx BETWEEN 140 AND 420`) y `user_view_preference` (`UNIQUE(userId, COALESCE(projectId, '00000000-0000-0000-0000-000000000000'::uuid), viewKey)`).
    - `audit_event` (índice `(projectId, targetType, targetId, occurredAt)` para `RF-33`), `outbox_event`, `idempotency_record`.
  - `src/seeds/synthetic.ts`: semillas 100% sintéticas equivalentes al escenario `PPV2`/`MERP`/`ILAB`/`AUDA` (sin datos reales ni clínicos, idempotentes).
- `tests/integration/database.test.ts`: pruebas contra PostgreSQL real verificando:
  1. Migración limpia desde BD vacía y re-ejecución idempotente (upgrade).
  2. Rechazo por BD de autoasignación en `access_grant` (`ST-04`) y de auto-aprobación en `access_request`.
  3. Rechazo por BD de `UPDATE` y `DELETE` sobre `audit_event` usando `asserta_app` (`ST-13`) y ausencia de evento tras rollback transaccional.
  4. Rechazo de cruces de proyecto en `task.parentId` y `task_dependency` (FK compuestas).
  5. Rechazo de `panelWidthPx`/`taskColWidthPx` fuera de rango en `user_preference` y unicidad en `user_view_preference` con `projectId IS NULL`.
  6. Ejecución idempotente de `pnpm db:seed`.

### Riesgos y mitigaciones
- *Incompatibilidad entre Drizzle y exclusion constraints / triggers avanzados:* escribir constraints complejas en migraciones SQL personalizadas versionadas junto al catálogo Drizzle.
- *Fuga de credenciales locales:* `.env` gitignored; `.env.example` solo declara claves sin valores; CI usa credenciales efímeras de contenedor de prueba y `gitleaks` bloquea secretos reales.

### Fuera de alcance en `AP-008`
Tablas de F4/F5 (`rate` con exclusion constraint, `time_entry`, `budget`, `external_issue`, `import_stage`, `export_job`, `pg-boss`) se añaden por migraciones expand-contract en sus respectivos tickets (`AP-031`, `AP-036..048`) para mantener diffs mínimos y revisables.
