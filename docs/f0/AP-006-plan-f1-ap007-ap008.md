# Plan formal F1 — `AP-007` (definitivo) y deltas de `AP-008` (Plan Mode)

| Campo | Valor |
|---|---|
| Estado | **`AP-007` implementado en `feat/AP-007-monorepo-ci`** (ver `docs/PROJECT-STATUS.md`); `AP-008` pendiente. Cierre técnico del Gate F0 por mandato ([acta](AP-006-acta-gate-f0.md)) |
| Fecha | 2026-11-30 (sustituye la versión del 2026-11-27) |
| Precedencia | Gate F0 aprobado → `AP-007` (`feat/AP-007-monorepo-ci`) → `AP-008` (`feat/AP-008-postgres-drizzle`) |
| ADR y requisitos | `ADR-001`, `ADR-002`, `ADR-003`, `ADR-004`, `ADR-008`, `ADR-009`, `ADR-010` · `RNF-10`, `RNF-11`, `RNF-12`, `ST-20` |
| Base | Commit candidato de F1 indicado en el informe de cierre (sin push) |

---

## 1. `AP-007` — Monorepo, convenciones y CI/CD

### 1.1 Objetivo
Base ejecutable y verificable del monorepo `pnpm` sobre Next.js 16 + React 19 + TypeScript estricto, con calidad, cadena de suministro y límites de arquitectura comprobados en cada PR. **Sin lógica de dominio, motor, esquema ni autenticación.**

### 1.2 Estructura (según [03 §2](../03-ARQUITECTURA.md); nombres de directorio normativos)
```text
apps/web/{app,components,server,public}      # Next 16 App Router; solo /api/v1/healthz en AP-007
apps/worker/src/                              # proceso Node separado; stub que arranca y registra
packages/{domain,scheduling-engine,database,contracts,authorization,integrations,ui,gantt-adapter}/src/
tests/{architecture,fixtures,integration,e2e,security,performance}/
infrastructure/docker/docker-compose.yml     # solo PostgreSQL 17 (roles e init en AP-008)
scripts/check-licenses.mjs                    # control de licencias (usa `pnpm licenses`)
.github/workflows/ci.yml
pnpm-workspace.yaml  package.json  tsconfig.base.json  eslint.config.mjs  .prettierrc.json
vitest.config.ts  .env.example  .gitignore  .gitleaks.toml  THIRD_PARTY_NOTICES.md
```
- Paquetes internos `@asserta/<directorio>` (`private: true`, nunca publicados): `@asserta/web`, `@asserta/worker`, `@asserta/domain`, `@asserta/scheduling-engine`, `@asserta/database`, `@asserta/contracts`, `@asserta/authorization`, `@asserta/integrations`, `@asserta/ui`, `@asserta/gantt-adapter`. Cada paquete exporta solo un marcador (`export {}`/constante de versión); el motor real es `AP-016`.
- `tests/fixtures` **no copia ni usa enlaces simbólicos** (frágiles en Windows): las pruebas leen `docs/f0/fixtures/engine/` por ruta relativa desde la raíz del repositorio.
- **Separación PoC ↔ producción (invariante):** `poc/` queda **fuera** de `pnpm-workspace.yaml`, de `tsconfig`, de `eslint`, `prettier`, `vitest` y de la CI; el código de producción no importa de `poc/` ni `poc/` de producción; sus `package-lock.json` no entran en `pnpm-lock.yaml`. Se añade `poc/README.md` con el aviso «desechable, no importar» y un test de arquitectura (A4) que lo verifica.

### 1.3 Versiones exactas verificadas (registro npm, 2026-11-30; política: ≥ 14 días salvo CVE)
`pnpm audit --audit-level=low` sobre este conjunto resuelto: **0 vulnerabilidades**; `pnpm peers check`: sin incidencias; 388 paquetes entre directos y transitivos.

| Paquete | Versión | Licencia | Publicada | Notas |
|---|---|---|---|---|
| `node` (local y CI) | `24.19.x` LTS | MIT | — | `engines.node >=24.19.0`, `engine-strict` |
| `pnpm` (`packageManager`) | `12.21.0` | MIT | 2026-11-13 | `12.22`/`12.23` descartadas (< 14 días) |
| `next` | `16.4.6` | MIT | 2026-11-09 | Active LTS |
| `react` · `react-dom` | `19.3.1` | MIT | 2026-10-14 | |
| `typescript` | `5.9.3` | Apache-2.0 | 2025-09-30 | Ratificada (mandato 2026-11-30); `6.0.3` solo con justificación técnica verificable; `7.x` incompatible con `typescript-eslint` |
| `zod` | `4.6.7` | MIT | 2026-10-12 | Validación `.strict()` del entorno |
| `pino` | `10.4.0` | MIT | 2026-10-02 | Logs JSON sanitizados |
| `tailwindcss` · `@tailwindcss/postcss` | `4.3.5` | MIT | 2026-11-06 | Tokens C · Asserta |
| `@fontsource-variable/inter-tight` · `@fontsource-variable/jetbrains-mono` | `5.3.0` | OFL-1.1 | 2026-07-19 | Fuentes locales, sin CDN |
| `eslint` · `@eslint/js` | `9.39.5` | MIT | 2026-07-10 | *Deprecated* en npm; `eslint 10` incompatible con `eslint-config-next 16.4.6` (riesgo R-A) |
| `typescript-eslint` | `8.73.0` | MIT | 2026-11-16 | Excepción CVE: corrige `GHSA-g3hv-75wg-m249` |
| `eslint-config-next` | `16.4.6` | MIT | 2026-11-09 | |
| `prettier` | `3.10.1` | MIT | 2026-11-12 | |
| `vitest` · `@vitest/coverage-v8` | `5.1.0` | MIT | 2026-11-02 | |
| `@playwright/test` | `1.65.1` | Apache-2.0 | 2026-11-13 | Solo Chromium en `AP-007` |
| `@types/node` · `@types/react` · `@types/react-dom` | `24.19.2` · `19.3.0` · `19.3.0` | MIT | 2026-09/10 | |

**Aplazados** (se instalan en su ticket): `drizzle-orm 0.45.4`, `drizzle-kit 0.31.11`, `pg 8.23.1` (`AP-008`); `pg-boss 12.38.2` (`AP-031`); `fast-check 4.10.2` (`AP-016`); `@tanstack/react-table 9.3.1` (`AP-024`); `lucide-react 1.73.0` (`AP-015a`); `openid-client 6.9.1` (`AP-009`); `@axe-core/playwright` (`MPL-2.0`, `AP-015a`). **Descartados:** `eslint-plugin-boundaries` (arrastra `minimatch` vulnerable; sustituido por tests propios) y `dependency-cruiser` (18.8.0 con 14 días justos).

**Licencias del conjunto (verificadas):** MIT 330, Apache-2.0 23, ISC 13, BSD-2 7, BSD-3 2, BlueOak-1.0.0 3, OFL-1.1 2, `MPL-2.0` 3 (`axe-core`, `lightningcss` ×2; solo desarrollo/build), `Apache-2.0 AND LGPL-3.0-or-later` 1 (`@img/sharp-win32-x64@0.35.6`, opcional de `next`), CC-BY-4.0, CC0-1.0, 0BSD, Python-2.0 (1 cada una). Sin GPL/AGPL/comercial. Tratamiento `LGPL`: `images: { unoptimized: true }` y entrada en `THIRD_PARTY_NOTICES.md`.

### 1.4 Configuración
- **Raíz:** `packageManager: "pnpm@12.21.0"`; `.npmrc` con `save-exact=true` y `engine-strict=true`; `pnpm-workspace.yaml` con `packages: [apps/*, packages/*]`, **`minimumReleaseAge: 20160`** (14 días, verificado que bloquea) y `minimumReleaseAgeExclude: [typescript-eslint, '@typescript-eslint/*']` (excepción CVE documentada); scripts de dependencias bloqueados salvo lista explícita (`onlyBuiltDependencies`).
- **TypeScript:** `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, ESM puro; `tsconfig.base.json` heredado por todos los paquetes; `references` solo de producción.
- **ESLint 9 flat config** (`typescript-eslint` strict, `eslint-config-next` en `apps/web`, `no-restricted-imports` por paquete); `ignores: ['poc/**', 'docs/**', '**/.next/**']`. **Prettier** 3 (`printWidth 100`, comillas simples) con `.prettierignore` para `poc/` y `docs/`.
- **Vitest 5** con `projects` (un proyecto por paquete + `tests/architecture`); cobertura `v8` solo informativa.
- **Playwright** (`tests/e2e`): `webServer` = `next start`; un smoke: `GET /api/v1/healthz → 200 {"status":"ok"}` y la portada renderiza; Chromium únicamente (Safari/Firefox: `P-30`, aplazada).
- **Next (`apps/web`):** `poweredByHeader: false`, `images: { unoptimized: true }`, cabeceras base (`X-Content-Type-Options`, `Referrer-Policy`, `Strict-Transport-Security`, `frame-ancestors 'none'`); la CSP completa sin `unsafe-inline` y el cookie `__Host-asserta_sid` llegan con `AP-009`/`AP-057`.
- **Variables de entorno:** `.env.example` solo con **nombres** (`NODE_ENV`, `APP_BASE_URL`, `LOG_LEVEL`, `DATABASE_URL`, `POSTGRES_PASSWORD`), nunca valores reales; `.env*` ignorados salvo el ejemplo; carga validada con Zod `.strict()` en `apps/web/server/env.ts` (falla al arrancar si falta o sobra algo); solo `NEXT_PUBLIC_*` para valores no secretos; ningún secreto en logs (`pino` con `redact`).
- **PostgreSQL 17 para desarrollo:** `docker-compose.yml` con `postgres:17.11-alpine3.24@sha256:<digest resuelto y registrado en AP-007>`, puerto `127.0.0.1:5432`, volumen con nombre, `healthcheck pg_isready`, contraseña tomada de `.env`. `17.12` solo cuando cumpla 14 días o por CVE.
- **`.gitignore`** (hoy no existe): `node_modules`, `.next`, `coverage`, `test-results`, `playwright-report`, `.env*` (salvo `.env.example`), `*.tsbuildinfo`.

### 1.5 Comandos raíz
| Comando | Función | Estado tras `AP-007` |
|---|---|---|
| `pnpm lint` | ESLint + Prettier `--check` | Real |
| `pnpm typecheck` | `tsc --noEmit` por paquete | Real |
| `pnpm test` | Vitest unitario + `tests/architecture` | Real |
| `pnpm test:e2e` | Playwright (smoke) | Real, 1 prueba |
| `pnpm build` | Build de producción de `apps/*` y paquetes | Real |
| `pnpm license:check` | `scripts/check-licenses.mjs` sobre `pnpm licenses list --json` + `THIRD_PARTY_NOTICES.md` | Real |
| `pnpm sbom --sbom-format cyclonedx` | Comando nativo de pnpm (no es un script: el nombre colisiona con el comando integrado) | Real |
| `pnpm dev` / `pnpm db:up` / `pnpm db:down` | Web + worker / Compose PostgreSQL 17 | Real |
| `pnpm test:integration`, `test:security`, `test:performance`, `db:migrate`, `db:seed` | — | **Placeholders que fallan con mensaje claro «no implementado (AP-008/…)»**; nunca verdes en falso |

### 1.6 CI (`.github/workflows/ci.yml`)
- Disparo: `pull_request` y `push` a `integration/**` y `main`; **nunca** `pull_request_target`. `permissions: contents: read`; `concurrency` con cancelación; `timeout-minutes`; sin secretos.
- Acciones fijadas por SHA completo: `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1` (v7.0.1), `actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1` (v7.1.0), `pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115` (v6.1.1), `actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9` (v7.0.2). Re-verificar SHA y antigüedad al implementar.
- Jobs: **`quality`** (`install --frozen-lockfile` → `lint` → `typecheck` → `test` → `build`); **`supply-chain`** (`pnpm audit --audit-level=moderate`, `license:check`, `pnpm sbom` como artefacto, **gitleaks CLI `8.30.1`** descargado con SHA-256 `551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb` verificado, sin `gitleaks-action` por requerir licencia en organizaciones); **`e2e`** (`playwright install --with-deps chromium` → `test:e2e`).
- Local equivalente: los mismos comandos; la CI no puede ser el único sitio donde corren.

### 1.7 Tests de arquitectura (`tests/architecture`, Vitest + API de TypeScript, sin dependencias nuevas)
| ID | Falla si… |
|---|---|
| A1 | `packages/scheduling-engine` importa `node:*`, `react`, `next`, `pg`, `drizzle-orm`, otro `@asserta/*` o usa `Temporal`, `Date.now`, `new Date()`, `Math.random`, `process.env` |
| A2 | `apps/web` contiene la directiva `'use server'` o ficheros `actions.*` |
| A3 | Se rompe la matriz de dependencias: `domain` → `apps/*`/`database`; `ui` → algo distinto de `contracts` + `gantt-adapter`; `database` → `apps/*`; ciclos entre paquetes |
| A4 | `poc/` aparece en el workspace, en un `tsconfig`/ESLint/Vitest raíz, es importado desde producción o importa de producción |
| A5 | `next.config` sin `poweredByHeader: false` e `images.unoptimized: true`; nombres de paquete distintos de la lista normativa |
| A6 (`AP-008`) | El esquema Drizzle usa `real`, `doublePrecision`, `float` o `money` |

### 1.8 Invariantes, riesgos y alternativas
- **Invariantes:** sin código de dominio ni datos reales; sin Server Actions; versiones exactas; sin CDN ni activos externos; motor sin Node/DOM; `poc/` aislado.
- **Riesgos:** `eslint 9` *deprecated* (AUD-14); la imagen Docker no se ha descargado ni su digest resuelto (R-B); `pnpm sbom`/`licenses` probados con `12.6.0` (R-C); `@img/sharp` opcional.
- **Alternativas descartadas:** `eslint-plugin-boundaries` (vulnerabilidad transitiva), `gitleaks-action` (licencia), `dependency-cruiser` (madurez), Turborepo/Nx (no hay necesidad con 10 paquetes; añadir cuando el tiempo de CI lo justifique).

### 1.9 Pruebas y evidencia exigidas al cerrar `AP-007`
`pnpm install --frozen-lockfile`, `lint`, `typecheck`, `test`, `build`, `test:e2e`, `license:check`, `pnpm audit`, `pnpm sbom`, gitleaks y `docker compose up -d` + `pg_isready`, con **comandos reales, exit codes y recuento de tests**; prueba negativa de cada test de arquitectura (A1..A5 fallan al introducir la violación); CI verde en un PR de la rama. Reportar explícitamente lo no ejecutado.

### 1.10 Fuera de alcance
Esquema y migraciones (`AP-008`), auth Entra (`AP-009`), motor (`AP-016`), UI C · Asserta (`AP-015a`), despliegue (`AP-058`), merge a `main` y despliegue (el push de ramas de trabajo está autorizado por `AGENTS.md` v1.2).

### 1.11 Preguntas para el responsable
**Ratificado (mandato 2026-11-30):** ámbito `@asserta/*`, `eslint 9.39.5` temporal, Chromium en CI, `typescript 5.9.3`. Pendiente solo la protección de rama en `main`/`integration/*` (IT/propietario del repositorio).

---

## 2. `AP-008` — Base PostgreSQL 17, Drizzle y migraciones (deltas incorporados)

### Objetivo y requisitos
PostgreSQL **17** local y de CI, roles de mínimo privilegio, esquema inicial Drizzle v1.1 con constraints duras, migraciones reproducibles (desde vacío y upgrade) y semillas sintéticas (`RNF-11`, `RF-03`, `RF-04`, `RF-13`, `RF-14`, `RF-34`, `ST-04`, `ST-13`).

### Archivos previstos (`feat/AP-008-postgres-drizzle`)
- `infrastructure/docker/{docker-compose.yml,init-roles.sql}` (imagen de `AP-007`): roles `asserta_migrator` (DDL, solo despliegue/CI), `asserta_app` (CRUD operativo; **solo `SELECT`/`INSERT` en `audit_event`**, sin DDL), `asserta_purge` (inactivo en runtime).
- `packages/database/{drizzle.config.ts,schema,migrations,queries,seeds}` con `drizzle-orm 0.45.4`, `drizzle-kit 0.31.11`, `pg 8.23.1`. Migración SQL explícita (`0000_init.sql`, `0001_constraints_and_roles.sql`) con:
  - `organization`, `user` (`UNIQUE(tid, oid)`), `session` (`idHash PK`, índice `(userId, revokedAt)`), `team`, `team_member`.
  - `access_grant` con `CHECK (principal_type <> 'user' OR principal_id <> granted_by)`; `access_request` con `CHECK (approver_id <> requester_id)`.
  - **`project`: `created_by NOT NULL` y `created_xid xid8 DEFAULT pg_current_xact_id()` inmutables (sin `owner_id`); `project_member`: `origin` (`project_creation`\|`membership_grant`\|`ownership_transfer`), `added_by`/`updated_by NOT NULL` fijados por *trigger* desde `current_setting('app.actor_id')`, `approved_by`, `CHECK (user_id <> added_by OR origin = 'project_creation')`, `CHECK (user_id <> updated_by OR origin = 'project_creation')`, *constraint trigger* que limita `project_creation` a `role = 'owner'`, `user_id = project.created_by` y `pg_current_xact_id() = project.created_xid` (índice único parcial); `access_grant` con `delegable`, `origin`, `derived_from_grant_id`, `CHECK (approved_by IS NULL OR approved_by <> granted_by)`, `CHECK (origin <> 'break_glass' OR (expires_at IS NOT NULL AND expires_at <= valid_from + interval '72 hours'))` y *trigger* de equipo destinatario; `task` con los `CHECK` de `engine-contract 1.1.1` (`actualFinish` solo con `completada`, `actualStart` no con `pendiente`, hito solo `pendiente`/`completada`, `progress` 0..100); `audit_event.outcome` enum; `economic_history` append-only (se crea en `AP-012`); `team_member` con `added_by NOT NULL`, `CHECK (user_id <> added_by)`. Sin columna `capability_overrides` (`EP-12`).**
  - `project` (`visibility`, `revision`), `calendar`, `calendar_version` (inmutable, sin `validFrom`), `calendar_exception`, `task` (FK compuesta `(parentId, projectId)`, sin `requestedStart`), `task_collaborator`, `task_dependency` (FK compuestas, `UNIQUE`, `CHECK(predecessorId <> successorId)`), `schedule_conflict`.
  - `user_preference` y `user_view_preference` (checks de rango y `UNIQUE(userId, COALESCE(projectId, '0000…'::uuid), viewKey)`).
  - **`audit_event` con `outcome` en un tipo/`CHECK` `ALLOW | DENY | ERROR`**, índice `(projectId, targetType, targetId, occurredAt)`; `outbox_event`; `idempotency_record`.
- **Tipos monetarios (normativos, `05`):** `rate.amount numeric(14,4)`, `costSnapshot`/`budget.amount numeric(14,2)`, moneda `'EUR'`; esas tablas llegan en `AP-031`/`AP-036..048`. En `AP-008` solo se instala el test **A6** (prohibido `real`/`double precision`/`float`/`money`).
- `src/seeds/synthetic.ts`: semillas 100 % sintéticas (`PPV2`/`MERP`/`ILAB`/`AUDA`), idempotentes, sin datos reales ni clínicos.
- `tests/integration/database.test.ts` contra PostgreSQL 17 real:
  1. Migración limpia desde vacío y re-ejecución (upgrade).
  2. Rechazo por BD de autoasignación en `access_grant` (`ST-04`) y de autoaprobación en `access_request`.
  3. **Rechazo por BD de `project_member`/`team_member` con `userId = addedBy` (salvo `project_creation` en la transacción de alta), de `project_creation` sobre un proyecto existente o con otro `userId` que el creador, y ausencia de la columna `capability_overrides` (`EP-12`, `ST-04`/`ST-06`).**
  4. Rechazo de `UPDATE`/`DELETE` sobre `audit_event` con `asserta_app` (`ST-13`), de un `outcome` fuera de `ALLOW/DENY/ERROR`, y ausencia de evento tras rollback.
  5. Rechazo de cruces de proyecto en `task.parentId` y `task_dependency`.
  6. `user_preference`/`user_view_preference`: rangos (`panelWidthPx`, `taskColWidthPx`), valores de enums cerrados (`theme`, `density`, `defaultZoom`, `panelMode`, `viewKey`), `visibleColumns`/`columnOrder` solo del catálogo por vista, `schemaVersion` válido y unicidad con `projectId IS NULL`; aislamiento por `userId`.
  7. Migraciones: desde vacío, **upgrade con datos sintéticos presentes** (`N-1 → N`), re-ejecución idempotente y verificación de que cada migración es expand-contract (sin `DROP`/`RENAME` destructivo en la misma versión).
  8. `pnpm db:seed` idempotente.

### Riesgos y mitigaciones
Drizzle y constraints avanzadas → SQL explícito versionado junto al catálogo; credenciales locales → `.env` ignorado, `.env.example` sin valores, gitleaks en CI; la imagen `17.11` puede cambiar de digest → se fija por digest.

### Fuera de alcance
Tablas de F4/F5 (`rate`, `time_entry`, `budget`, `external_issue`, `import_stage`, `export_job`, `pg-boss`) por migraciones expand-contract en sus tickets (`AP-031`, `AP-036..048`).
