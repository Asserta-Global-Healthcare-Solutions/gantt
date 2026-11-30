# Modelo lógico y control de acceso (v1.1 consolidada)

Versión 1.1 | Fecha: 2026-11-27 | Respaldada por `ADR-004`, `ADR-005`, `ADR-008`, `ADR-009` | Historial v1.0 en commit `0de3056`

PostgreSQL 17 (versión mayor de referencia): UUID PK, timestamps UTC generados en servidor, FKs compuestas para evitar cruces de proyecto, `CHECK`, `UNIQUE` y exclusion constraints. Single tenant corporativo (`organization` evita configuración dispersa, no implica SaaS). Sin borrados destructivos en cascada sobre registros históricos; purga solo mediante rol DB separado y procedimiento auditado. Migraciones Drizzle expand-contract versionadas.

## 1. Esquema lógico v1.1

| Tabla | Campos principales e invariantes |
|---|---|
| `organization` | `id`, `entraTenantId` unique, `timezone`, `currency ('EUR')`, `settings` |
| `user` | `id`, `orgId`, `tid`, `oid`, `displayName`, `upn`, `active`, `lastGraphCheckAt`, `anonymizedAt`; `UNIQUE(tid, oid)` |
| `access_grant` | **Sustituye `user_role` (`CH-08`):** `id`, `principalType (user\|team)`, `principalId`, `capability`, `scopeType (org\|team\|project)`, `scopeId`, `includesRestricted bool DEFAULT false`, `grantedBy`, `approvedBy?`, `reason`, `validFrom`, `expiresAt?`, `revokedAt?`, `revokedBy?`; **`CHECK (principalType <> 'user' OR principalId <> grantedBy)`** (prohibida autoasignación) |
| `access_request` | **Nueva (`CH-08`, break-glass):** `id`, `projectId`, `requesterId`, `capability`, `reason`, `durationHours (1..72)`, `status`, `approverId`, `decidedAt`, `grantId`; `CHECK (approverId <> requesterId)` |
| `team` / `team_member` | `id`, `orgId`, `name`; `teamId`, `userId`, `approvalStatus`, `approvedBy?` (segundo aprobador al modificar pertenencia propia a equipo con grants) |
| `project` | `id`, `orgId`, `code` unique/org, `name`, `ownerId`, `clientLabel`, `teamId`, `visibility (standard\|restricted)`, `status`, `startDate`, `deadline`, `calendarVersionId`, `revision bigint`, `activeBaselineId`, `createdAt`, `archivedAt` |
| `project_member` | `projectId`, `userId`, `role (owner\|manager\|member\|viewer)`, `addedBy` (NOT NULL), `approvedBy?`, `capabilityOverrides jsonb DEFAULT '{}'` con forma cerrada `{ "deny": [capability de proyecto] }` (**solo restringe**, nunca concede; `CHECK` de forma y de catálogo); `UNIQUE(projectId, userId)`; **`CHECK (userId <> addedBy OR role = 'owner')`** (autoasignación solo como `owner` en la transacción de creación del proyecto con `project.create`); proteger último `owner` |
| `task` | `id`, `projectId`, `parentId`, `kind (group\|task\|milestone)`, `sortKey` (indexación fraccionaria lexicográfica generada en servidor), `name`, `description`, `status`, `priority`, `progress (0..100)`, `responsibleUserId?`, `durationDays`, `estimatedEffortMinutes` (nunca sobrescrito por asignaciones), `scheduleMode (auto\|manual)`, `notBefore?`, `fixedStart?`, `deadline?`, `computedStart`, `computedEndExclusive`, `actualStart?`, `actualFinish?`, `remainingDurationDays?`, `remainingAsOf?`, `revision`, `archivedAt` (sin `requestedStart`) |
| `task_collaborator` | **Nueva (`CH-05`):** `taskId`, `userId`, `projectId`; `UNIQUE(taskId, userId)`; FK compuesta `(taskId, projectId)` |
| `task_dependency` | `id`, `projectId`, `predecessorId`, `successorId`, `type (FS\|SS\|FF\|SF)`, `lagDays int`; FK compuestas; `UNIQUE(predecessorId, successorId, type)`; `CHECK(predecessorId <> successorId)` |
| `schedule_conflict` | **Nueva (`CH-02`):** `id`, `projectId`, `revision`, `dependencyId`, `successorId`, `kind (MANUAL\|FACT)`, `requiredDate`, `actualDate`, `deficitDays`, `acknowledgedBy`, `acknowledgedAt`; derivada del snapshot y reconstruible |
| `calendar` / `calendar_version` | `id`, `orgId`, `name`; `id`, `calendarId`, `version`, `timezone`, `weekdayMinutes int[7]`, `createdBy`, `createdAt` (**sin `validFrom`**, inmutable) |
| `calendar_exception` | `calendarVersionId`, `date`, `availableMinutes int >= 0`, `reasonCode`; `UNIQUE(calendarVersionId, date)` |
| `resource` / `resource_absence` | `id`, `orgId`, `userId` nullable `UNIQUE` (1:1 automático en horas/asignaciones), `name`, `teamId`, `kind (human\|virtual)`, `active`, `calendarVersionId`; `resource_absence(resourceId, date, minutes, reasonCode mínimo sin detalle médico, version)` |
| `assignment` / `assignment_day` | `assignment(id, projectId, taskId, resourceId, mode ('total'), totalMinutes, revision)`, `UNIQUE(taskId, resourceId)`; `assignment_day(assignmentId, date, minutes, calcVersion)` derivado reconstruible |
| `baseline` / `baseline_*` | `baseline(id, projectId, sourceRevision, engineVersion, calendarVersionId, label, actorId, createdAt)` + `baseline_task`, `baseline_dependency`, `baseline_assignment` inmutables sin costes privados ni secretos |
| `time_entry` / `rate` | `time_entry(id, projectId, taskId, resourceId, workDate, minutes > 0, status, note, approvedBy, approvedAt, rateSnapshot decimal(14,4)?, costSnapshot decimal(14,2)?, costStatus (complete\|incomplete), revision)`; `rate(id, resourceId, validFrom, validTo, amount decimal(14,4), currency 'EUR')` con **exclusion constraint sin solapamiento** |
| `budget` / `expense` | `projectId`, `amount decimal(14,2)`, `currency 'EUR'`, `category`, `kind (planned\|actual)`, `revision`; acceso solo con `financial.*` |
| `comment` / `mention` / `document_link` | `comment` sanitizado; `mention(commentId, userId)` unique; `document_link` HTTPS allowlist sin descarga server-side |
| `notification` / `notification_preference` | `userId`, `projectId`, `eventId`, `kind`, `readAt`, `payload` mínimo; dedupe `(eventId, channel, recipient)` |
| `user_preference` | **Nueva (`CH-16`, `RF-34`, `DA-18`):** `userId` PK FK `user`, `schemaVersion int DEFAULT 1`, `theme (light\|dark)`, `density (estandar\|compacta)`, `defaultZoom (dia\|semana\|mes\|anio)`, `navCollapsed bool`, `panelMode (dock\|float\|closed)`, `panelWidthPx int CHECK (300..560)`, `taskColWidthPx int CHECK (140..420)`, `revision int`, `updatedAt`; aislamiento estricto al propio `userId` |
| `user_view_preference` | **Nueva (`CH-16`, `RF-34`, `DA-18`):** `id` PK, `userId` FK `user`, `projectId` FK `project` nullable (`ON DELETE CASCADE`), `viewKey` enum cerrado (`gantt\|table\|board\|home\|projects\|portfolio\|resources\|timesheets`), `schemaVersion int DEFAULT 1`, `zoom (dia\|semana\|mes\|anio)` nullable, `visibleColumns text[]`, `columnOrder text[]`, `revision int`, `updatedAt`; `UNIQUE(userId, COALESCE(projectId, '00000000-0000-0000-0000-000000000000'::uuid), viewKey)`; catálogo cerrado sin almacén KV arbitrario |
| `template` / `template_version` | `orgId`, `name`, `version`, `creatorId`, `schemaVersion`, `snapshotJson` (sin miembros, grants, horas, costes ni secretos) |
| `integration_config` / `external_issue` | `integration_config(projectId?, provider, enabled, encryptedCredentialRef, publicConfig, revision)`; `external_issue(projectId, taskId, cloudId, issueId, issueKey, audienceMode (linkOnly\|metadata), status?, summary?, lastSync, visibilityState)`, **`UNIQUE(projectId, cloudId, issueId)`** |
| `import_stage` / `export_job` | `ownerId`, `projectId`, `status`, `hash`, `revision`, `expiresAt` (TTL 24 h), `privateObjectRef`, `errorSummary` |
| `audit_event` | `id`, `orgId`, `projectId?`, `actorType`, `actorId`, `actorTid`, `actorOid`, `action`, `targetType`, `targetId`, `outcome (ALLOW\|DENY\|ERROR)`, `occurredAt` UTC, `correlationId`, `revision?`, `diff` sanitizado; **append-only** (sin `UPDATE`/`DELETE` para cuenta app); índice `(projectId, targetType, targetId, occurredAt)` para historial `RF-33` |
| `outbox_event` / `session` / `idempotency_record` | `outbox_event` en misma transacción que mutación; `session(idHash PK, userId, createdAt, lastSeenAt, expiresAt, revokedAt)` con índice `(userId, revokedAt)` para revocación masiva; `idempotency_record(actorId, operation, key, requestHash, resultRef, expiresAt)` |

## 2. Matriz de autorización (deny-by-default con alcance, `ADR-004`)
Capabilities cerradas: `platform.admin`, `project.create`, `project.read`, `portfolio.read`, `resource.capacity.read`, `financial.read`, `financial.write`, `project.export`, `audit.read`, `integration.manage`, `time.approve`, `membership.manage`.

- **Regla base:** denegar por defecto. Solo se permite si el usuario está activo, el estado del proyecto admite la acción (archivado = solo lectura) y existe `project_member` adecuado **o** un `access_grant` activo cuyo alcance (`org ⊇ team ⊇ project`) cubre el proyecto (en `visibility = restricted` exige `includesRestricted = true` o alcance `project`).
- **Invariantes:** `platform.admin` **no** otorga `project.read` ni `financial.read`; prohibida autoasignación (`CHECK` + servicio + segundo aprobador en equipos con grants) tanto en `access_grant` como en `project_member` y `team_member`; **ninguna vía crea o amplía privilegios por membresía**: (i) `membership.manage` solo asigna roles **≤ al propio** (solo un `owner` crea `owner`/`manager`; un `manager` solo `member`/`viewer`), (ii) el actor no puede asignarse ni elevarse a sí mismo (`actor ≠ target` para altas y cambios de rol; en equipos con grants exige segundo aprobador), (iii) `capabilityOverrides` solo **resta** capabilities al rol y nunca otorga: cualquier capability adicional (`financial.*`, `audit.read`, `project.export`, `integration.manage`, `time.approve`) se concede únicamente con `access_grant` (aprobación, `capability ⊆ concedente`), (iv) añadir a un `platform.admin` como miembro de un proyecto restringido exige aprobación del `owner` (misma vía que break-glass); recurso de proyecto sin acceso devuelve **`404`** (`E-13`), acción prohibida sobre recurso legible devuelve **`403`**; `user_preference` / `user_view_preference` accesibles **únicamente** por el propio `userId` (ni `platform.admin`, `ST-23`).

| Acción | `platform.admin` | Dirección (con grants) | Owner/Manager proyecto | Miembro | Lector |
|---|---|---|---|---|---|
| Gestión plataforma (usuarios, equipos, calendarios, conectores) | sí | no | no | no | no |
| Crear proyecto | con `project.create` | con `project.create` | con `project.create` | no | no |
| Leer contenido de proyecto | **no por defecto** (requiere membresía/break-glass) | solo con `project.read` | propio | propio | propio |
| Leer agregados de cartera | no por defecto | con `portfolio.read` (`P-13`) | proyectos propios | proyectos propios | proyectos propios |
| Editar plan, baselines, plantilla, miembros | no (salvo membresía) | no (salvo membresía) | sí | no | no |
| Editar estado/progreso | no | no | sí | tareas asignadas (`P-28`) | no |
| Registrar horas / Aprobar horas | no | no / con `time.approve` | propias / con `time.approve` | propias / no | no / no |
| Ver / editar costes | **no por defecto** | con `financial.read/write` | con `financial.read/write` | no | no |
| Historial funcional (`RF-33`) | solo con `project.read` | solo con `project.read` | propio (costes según `financial.read`) | propio (sin costes) | propio (sin costes) |
| Auditoría de seguridad (`audit.read`) | con `audit.read` y alcance | con `audit.read` y alcance | no (usa `RF-33`) | no | no |
| Preferencias propias (`RF-34`) | solo propias | solo propias | solo propias | solo propias | solo propias |
