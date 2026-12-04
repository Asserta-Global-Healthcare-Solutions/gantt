# Arquitectura técnica consolidada (v1.1)

Versión 1.1 | Fecha: 2026-11-27 (rev. 2026-11-30) | Respaldada por `docs/adr/0001..0010` | Historial v1.0 en commit `0de3056`

## 1. Diseño y stack fijado (`ADR-001`, `ADR-010`)
Monolito modular TypeScript (`strict: true`) en monorepo **pnpm workspaces** (`Node.js 24 LTS`):
- **Web y BFF/API HTTP:** **Next.js `16.4.6`** (Active LTS, App Router, Turbopack) + **React `19.3.1`**. Todas las mutaciones pasan exclusivamente por **`/api/v1`** (prohibido mutar mediante Server Actions, `CH-10`).
- **UI y tablas:** sistema de diseño oficial **C · Asserta** (`packages/ui`) sobre tokens CSS + **Tailwind CSS `4.3.5`** + **`@tanstack/react-table` `9.3.1`** + fuentes locales OFL-1.1 e iconos Lucide (sin CDN).
- **Renderizador Gantt:** **renderizador propio virtualizado** en `packages/gantt-adapter` (`ADR-002`, `P-38` aprobada).
- **Dominio y motor:** paquetes puros sin dependencias de infraestructura; `packages/scheduling-engine` isomórfico (mismo código en navegador para preview y en servidor como autoridad, sin `Temporal`, Node ni DOM, `ADR-003`).
- **Persistencia y cola:** **PostgreSQL 17** (versión mayor de referencia) + **Drizzle ORM `0.45.x`** + **`pg` `8.23.x`** + **Zod `4.6.x`** (`.strict()`). Worker separado (`apps/worker`) con **outbox transaccional** + cola persistente **`pg-boss`** sobre PostgreSQL (sin microservicios ni Redis inicial).
- **Logging, pruebas y licencias:** `pino` (JSON sanitizado), `vitest`, `fast-check`, `playwright`. Configuración `images: { unoptimized: true }` y registro en `THIRD_PARTY_NOTICES`/SBOM del tratamiento de `@img/sharp` (`LGPL-3.0-or-later`, `ADR-001`).

```mermaid
flowchart TD
 U[Navegador corporativo<br/>Gantt propio + preview local] -->|HTTPS + cookie __Host-| W[Next.js 16 UI y BFF /api/v1]
 W -->|OIDC PKCE openid-client| E[Microsoft Entra ID]
 W -->|Graph User.Read.All ≤15 min| E
 W --> A[Servicios de aplicación y autorización deny-by-default]
 A --> D[Dominio: proyectos, tareas, recursos, costes, prefs RF-34]
 A --> S[Motor puro isomórfico engine-contract 1.1.1]
 A --> P[(PostgreSQL: datos, sesiones, audit_event, outbox)]
 P --> Q[pg-boss / Jobs persistentes]
 Q --> J[Worker separado]
 J --> T[Teams Workflows · OAuth tenant]
 J --> I[Jira Cloud · OAuth 3LO lectura]
 J --> X[Exportación local XLSX/CSV/JSON/PDF/PNG]
 J --> P
 W -->|SSE autorizado o polling 15-30s| U
```

## 2. Estructura del repositorio (`AP-007`)
```text
apps/web/{app,components,server,public}
apps/worker/src/
packages/domain/src/{projects,tasks,resources,time,costs,templates,preferences}
packages/scheduling-engine/src/{calendar,graph,schedule,cpm,baseline,distribution,cost}
packages/database/{schema,migrations,queries,seeds}
packages/contracts/src/
packages/authorization/src/
packages/integrations/src/{jira,teams,graph}
packages/ui/src/
packages/gantt-adapter/src/
tests/{fixtures,integration,e2e,security,performance,architecture}
docs/{adr,f0,runbooks,manuals}
infrastructure/{docker,deploy}
.github/workflows/
AGENTS.md
```
Reglas de dependencia verificadas por tests automáticos en CI: `UI → contracts + gantt-adapter`; `application → domain + scheduling-engine + ports`; `infrastructure → ports`; **`packages/scheduling-engine`** no importa React, ORM, HTTP, `process.env`, `Date.now()` ni `Temporal`. Prohibido calcular fechas autoritativas dentro de callbacks visuales.

## 3. Renderizador Gantt (`ADR-002`, `P-38` aprobada)
Tras `AP-003` sobre build de producción Next.js 16.4.6 + React 19.3.1 (1.000 tareas / 2.000 vínculos), se aprueba el **renderizador propio virtualizado** en React 19 + TypeScript:
- Virtualización vertical de filas y horizontal de timeline/columnas (escala Día multi-año) + indexación espacial y clipping de los 2.000 vínculos (FS/SS/FF/SF, ruta crítica `--crit-link`, conflictos `--signal` trazo `3 3`).
- WBS 3 niveles plegable, hitos convención A, líneas base (3 px), barra real vs planificada, drag/resize con puntero/teclado y preview en vivo, zoom (día/semana/mes/año), panel adaptable (`ResizeObserver` ≥ 480 px), teclado WCAG 2.2 AA (`role="treegrid"`) y fidelidad 100% a **C · Asserta**.
- **Criterios de rendimiento E2E obligatorios en F2:** motor cliente ≤ 50 ms p95; drag preview E2E ≤ 100 ms p95; `/plan/preview` servidor ≤ 2.000 ms p95; primera vista ≤ 3.000 ms p95; scroll ≥ 45 fps sostenidos; `preview_mismatch = 0`.
- **Alternativa contingente (no aprobada automáticamente):** DHTMLX Gantt Community `10.1.0` MIT solo mediante nuevo ADR ante bloqueo material en F2. **Prohibidas bibliotecas Gantt comerciales/PRO.**

## 4. Identidad, sesiones y autorización (`ADR-004`)
- Entra ID single-tenant (`assignment required`, sin invitados en v1), Authorization Code + PKCE vía `openid-client`, validación de firma/`iss`/`aud`/`exp`/`tid`/`nonce`, identidad estable `(tid, oid)`.
- **Sin dependencia de CAE:** sesiones opacas (256 bits, hash SHA-256 en PostgreSQL), cookie `__Host-asserta_sid` (`Secure`, `HttpOnly`, `SameSite=Lax`), protección CSRF e invalidación masiva por usuario. Objetivos provisionales pendientes de IT/Seguridad: máximo **8 h**, inactividad **30 min**, detección de bajas corporativas **≤ 15 min** vía Microsoft Graph (`User.Read.All` aplicación, política de indisponibilidad `P-37`).
- **Autorización server-side deny-by-default:** `access_grant` (`org`/`team`/`project`) + `project_member`; `platform.admin` sin `project.read`; prohibida autoasignación (`CHECK` + servicio + segundo aprobador en equipos con grants); break-glass con aprobador distinto y caducidad (`P-15`); `404` en proyectos inaccesibles; filtrado de campos económicos en servidor; aislamiento estricto por `userId` en preferencias `RF-34`.

## 5. API `/api/v1` y concurrencia
REST JSON versionado bajo `/api/v1` con esquemas Zod `.strict()` y OpenAPI revisado. Códigos: `400`, `401`, `403`, `404`, `409` (revisión), `422` (dominio / `CONFLICTS_NOT_ACKNOWLEDGED`), `429`. Error sanitizado `{code, message, fieldErrors, correlationId, details}`. `expectedRevision` / `If-Match` obligatorio en mutaciones de plan; `Idempotency-Key` en commit de plan, importación y horas.

| Método / ruta | Finalidad |
|---|---|
| `GET /me`, `GET /me/tasks` | Perfil, capabilities y tareas propias (responsable/colaborador/asignado) |
| `GET\|PUT /me/preferences`, `PUT /me/preferences/views/:viewKey`, `PUT /me/preferences/projects/:projectId/views/:viewKey`, `POST /me/preferences/reset` | Preferencias versionadas (`RF-34`, catálogo cerrado, aislamiento estricto por `userId`) |
| `GET\|POST /projects`, `GET\|PATCH /projects/:id`, `POST /projects/:id/{archive,restore}` | Ciclo de vida y metadatos de proyectos |
| `GET /projects/:id/tasks`, `PATCH /projects/:id/tasks/:taskId` | Snapshot autorizado de Gantt/Tabla y edición de campos no planificables |
| `POST /projects/:id/plan/preview`, `POST /projects/:id/plan/commit` | Preview autoritativo y confirmación atómica con `acknowledgedConflicts`, `expectedRevision` e idempotencia |
| `GET /projects/:id/history`, `GET /projects/:id/tasks/:taskId/history` | Historial funcional (`RF-33`, paginación por cursor, filtrado económico server-side) |
| `GET\|PUT /projects/:id/members`, `GET\|POST /projects/:id/access-requests` | Membresías y flujo break-glass |
| `GET\|POST /calendars`, `GET\|POST /projects/:id/baselines`, `GET /projects/:id/baselines/:baselineId/compare` | Calendarios inmutables y comparación de líneas base |
| `GET /portfolio`, `GET /resources/capacity` | Cartera y capacidad multi-proyecto autorizadas |
| `POST\|PATCH /time-entries`, `POST /time-entries/:id/{submit,approve,reopen}` | Flujo de horas y congelación de tarifas |
| `GET\|PATCH /projects/:id/budget`, `GET\|POST /projects/:id/tasks/:taskId/comments` | Presupuesto/costes (`financial.*`) y comentarios/menciones |
| `GET\|PATCH /notifications`, `GET /projects/:id/events` | Bandeja in-app e invalidación SSE autorizada (fallback polling 15–30 s) |
| `POST /imports/preview`, `POST /imports/:id/commit`, `POST /exports`, `GET /exports/:id{/download}` | Staging de importación atómica y exportación con descarga reautorizada |
| `GET\|POST /templates`, `POST /templates/:id/instantiate` | Plantillas versionadas sin datos de usuarios/costes/secretos |
| `GET\|PATCH /projects/:id/integrations`, `POST /projects/:id/jira/{link,sync}` | Conectores Teams/Jira autorizados |
| `GET /admin/audit`, `GET /admin/jobs`, `POST /admin/users/:id/revoke-sessions` | Auditoría de seguridad append-only, DLQ y revocación de sesiones |

Contrato AP-013 implementado: `DELETE /projects/:id/members/:userId` exige revisión y elección explícita para responsables (`P-27`); `POST /projects/:id/ownership` transfiere propiedad a otra persona sin modificar el rol propio (`EP-12`, varios owners). [Detalle HTTP y evidencia](f0/AP-013-entrega.md). Cambios de calendario o fechas con impacto de plan permanecen protegidos por el futuro preview/commit, no se recalculan aquí.

Contrato AP-014.1 implementado: `GET /projects/:id/tasks`, `GET|PATCH /projects/:id/tasks/:taskId` y `POST /projects/:id/tasks/:taskId/move`; revisión de proyecto explícita, campos cerrados y persistencia solo sin impacto. Operaciones WBS puras alimentan la validación/motor posterior. [Contrato y guardas](f0/AP-014-entrega.md). No se declara completo AP-014 ni se añade motor paralelo/borrador persistente.

## 6. Integraciones, outbox, import/export y operación (`ADR-006..010`)
- **Teams Workflows (`ADR-006`):** modo restringido al tenant prioritario (OAuth Entra, sin firma SAS); `Anyone` prohibido sin aceptación expresa IT+Seguridad; PoC Service Principal previa a `AP-046` (`P-22`); cuenta de servicio con co-owners; protección SSRF y Adaptive Card mínima.
- **Jira Cloud (`ADR-007`):** solo lectura vía OAuth 3LO (`read:jira-work`/`read:issue:jira` + rotación atómica de refresh token); `linkOnly` por defecto, `metadata` solo con audiencia compatible declarada (`D-17`, `P-21`); polling 15 min + purga ante pérdida de acceso.
- **Outbox, importación y exportación (`ADR-009`, `ADR-010`):** `outbox_event` en transacción con el plan y `audit_event`; worker `pg-boss` con leases, dedupe, backoff/jitter, DLQ y reautorización al ejecutar; importación staging (≤ 10 MB / 10.000 filas, sin macros/fórmulas/ZIP bomb); exportación CSV/XLSX neutralizada, JSON versionado y PDF/PNG local en worker (`playwright` aislado, sin SaaS externos), almacenamiento privado cifrado TTL 24 h.
- **Operación y continuidad (`ADR-010`):** Docker Compose local con PostgreSQL y simuladores OIDC/Teams/Jira; staging/prod UE (`P-08`), TLS, BD privada, secret manager, backups automáticos cifrados + WAL/PITR, objetivos provisionales **RPO ≤ 4 h / RTO ≤ 8 h** (`P-07`/`P-36`), pruebas trimestrales de restauración (`AP-058`, `AP-053`), logs `pino` sanitizados y pipeline CI con lint, typecheck, unit, integration, SCA, SBOM, `license:check` y secret scan.

Contrato parcial AP-017.1: `GET/POST /api/v1/admin/calendars`, `GET /api/v1/admin/calendars/:calendarId`, `POST /api/v1/admin/calendars/:calendarId/versions`, `GET /api/v1/admin/calendars/:calendarId/versions/:versionId`. Requiere `platform.admin` org; no otorga acceso a proyectos. Publicación de instantánea completa con `expectedVersion`,409 si cambió; no aplica versiones a proyectos. [Contrato y evidencia](f0/AP-017-entrega.md). Editor y preview/commit de cambio de calendario pendientes en AP-017/AP-021.

AP-021 (2026-12-04): [preview/commit y persistencia](f0/AP-021-entrega.md), [OpenAPI3.1](api/plan.openapi.json). POST preview sin borrador con recibo firmado; commit recalcula y guarda atómicamente revisión/inputs/derivados/conflictos/ack/auditoría/outbox/sesiones/idempotencia. Calendario de proyecto cambia mediante ese flujo. Política P-28,404 inaccesibles y reautorización de replay. Grupos vacíos null y vínculos archivados; escrituras por lotes parametrizadas con referencias verificadas y sanitizadores compartidos. Motor/CPM sin cambios; editor AP-017 y preview gráfico AP-022/AP-024 pendientes.
