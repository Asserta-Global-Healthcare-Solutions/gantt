# Backlog de implementación consolidado (v1.1)

Versión 1.1 | Fecha: 2026-11-27 (rev. 2026-11-30) | Sincronizado con `docs/backlog.csv` | Historial v1.0 en commit `0de3056`

**59 tickets** (+ subtareas `AP-011a/b` y `AP-015a/b`, **61 filas** en total; **0 dependencias `P0 → P1`**).
**P0** = imprescindible para piloto; **P1** = imprescindible para v1 completa. `S/M/L` indican tamaño relativo (los `L` se dividen en subtareas antes de implementar). Las estimaciones de calendario se revisan tras F0 (`D-18`).

## F0 — Definición y PoC

| ID | Prioridad | Historia/tarea | Requisitos | Depende de | Aceptación | Tam. | Estado |
|---|---|---|---|---|---|---|---|
| AP-001 | P0 | Descubrimiento, auditoría y decisiones | Transversal | — | (a) Técnico aceptado; (b) sponsor y resp. funcional (`P-01/P-02`) y PRD v1.1 validado | M | (a) Aprobado; (b) pend. `P-01`/`P-02` (no bloquea el Gate F0 técnico) |
| AP-002a | P0 | Dirección visual oficial (**C · Asserta**) | RF-06, RF-31, RNF-07, RNF-08 | AP-001 | C · Asserta aprobada, sistema de diseño fijado; A y B archivados como evidencia histórica | M | **Cerrado (2026-11-26)** |
| AP-002b | P0 | Diseño completo (17 pantallas y 7 recorridos sobre C) | RF-06, RF-07, RF-11, RF-12, RF-17, RF-18, RF-33, RF-34, RNF-07, RNF-08 | AP-002a | 17 pantallas navegables en claro/oscuro, 7 estados, 51 cargas `axe-core` 0 errores; pendiente cierre visual humano, **aplazado hasta `AP-015a` sin bloquear `AP-007`/`AP-008`**; `P-30`/`P-31` aplazadas a `AP-015a`, `AP-022` y `AP-052` | M | **Entregado (pend. cierre visual)** |
| AP-003 | P0 | PoC comparativa Gantt (Next 16 + React 19) | RF-06, RF-07, RF-15, RF-16, RNF-03, RNF-07, RNF-12 | AP-002a, AP-004 | Build producción 1.000/2.000 para Frappe, SVAR, DHTMLX Community y render propio; `P-38` aprobada (render propio) y validación metodológica cerrada | L | **Cerrado (`P-38` aprobada)** |
| AP-004 | P0 | Contrato del motor v1.1 y 90 casos dorados | RF-08, RF-09, RF-10, RF-15, RF-19, RF-21 | AP-001 | `engine-contract 1.1.1`, 90 fixtures v1.1.0 + 15 v1.1.1 y 117 tests oráculo, `P-14` y `P-24` resueltas | L | **Cerrado (2026-11-25)** |
| AP-005 | P0 | Threat model, privacidad y matriz ENS preliminar | RF-01, RF-13, RF-14, RNF-01, RNF-02, RNF-13 | AP-001 | Base técnica aceptada sujeta a auditoría independiente (`DA-01..19`, `ST-01..23`, ENS RD 311/2022, ASVS 5.0.0); aprobaciones corporativas pendientes | M | **Base técnica aceptada (aprob. ext. pend.)** |
| AP-006 | P0 | ADR-001..010, consolidación v1.1 y planes F1 | RF-01, RF-28, RF-29, RNF-12, RNF-14 | AP-003, AP-004, AP-005 | 10 ADRs consolidados, especificación v1.1 consolidada, planes `AP-007`/`AP-008` listos; bloqueos externos trazados | M | **Entregado (pend. Gate F0)** |

## F1 — Fundamentos

Entrega técnica 2026-12-01: [AP-008](f0/AP-008-entrega.md) y [AP-016](f0/AP-016-entrega.md), CI de integración verde en `8ae1039`, en revisión humana; no se cierra la fase ni se sustituyen los criterios de aceptación.

| ID | Prioridad | Historia/tarea | Requisitos | Depende de | Aceptación | Tam. |
|---|---|---|---|---|---|---|
| AP-007 | P0 | Inicializar monorepo Next 16/React 19 y CI | RNF-10, RNF-12 | AP-006 | pnpm workspaces con versiones exactas verificadas (plan definitivo en `docs/f0/AP-006-plan-f1-ap007-ap008.md`), lint, typecheck, Vitest + Playwright, lockfile, SCA, SBOM CycloneDX, `license:check`, secret scan, `.env.example`, tests de arquitectura (incl. aislamiento de `poc/`), PostgreSQL 17 en Docker y build verde en PR | M |
| AP-008 | P0 | Base PostgreSQL, Drizzle y migraciones | RNF-11, RF-03, RF-04 | AP-007 | Migraciones reproducibles desde vacío y upgrade en PostgreSQL 17; Docker Compose local; semillas sintéticas; constraints, roles DB, enum `audit_event.outcome` (`ALLOW`/`DENY`/`ERROR`) y `CHECK` de `project_member` verificados | M |
| AP-009 | P0 | OIDC Entra (`openid-client`), sesiones opacas y Graph | RF-01, RF-02, RNF-01 | AP-007, AP-008, AP-005 | Single tenant PKCE/nonce; sesiones revocables en BD sin CAE; revocación masiva; revalidación Graph (`P-09/32/33/37`); `ST-02`, `ST-03` | L |
| AP-010 | P0 | Usuarios, equipos y administración operativa | RF-02, RF-32 | AP-009 | Alta por `(tid, oid)`, desactivar e invalidar sesiones, equipos, último admin protegido (`ST-11`); auditoría | M |
| AP-011a | P0 | Autorización centralizada: modelo `access_grant` y evaluador deny-by-default | RF-13, RNF-01 | AP-009, AP-010 | Grants `org`/`team`/`project`, scopes de proyecto/finanzas/export, `404` anti-enumeración; sin `capabilityOverrides` (capabilities de rol cerradas; excepciones solo por `access_grant`); `ST-01`, `ST-09` | M |
| AP-011b | P0 | Concesiones, prohibición de autoasignación y break-glass | RF-13, RF-14, RNF-01 | AP-011a | `CHECK` + servicio contra autoasignación en `access_grant`, `project_member` y `team_member` con `addedBy` (`EP-12`; `project_creation` solo en la transacción de alta), transferencia de propiedad solo por el `owner`, roles asignables ≤ al propio, segundo aprobador equipo con grants, break-glass (`P-15`); `ST-04..06`, `ST-08`, `AT-21` | M |
| AP-012 | P0 | Auditoría append-only y outbox transaccional | RF-14, RNF-09, RNF-11 | AP-008, AP-011a | Eventos mínimos actor/revisión/diff sanitizado sin valores económicos; tabla `economic_history` append-only; rollback sin éxito; rol app sin `UPDATE`/`DELETE` (`ST-13`) | M |
| AP-013 | P0 | CRUD proyectos, visibilidad y membresías | RF-03, RF-13 | AP-011a, AP-012 | Crear, editar, `visibility`, archivar/restaurar; revocación de responsable (`P-27`); acceso revocado inmediato local; altas, cambios y bajas de `project_member` sin autoasignación, elevación, degradación de iguales ni atribución de propiedad (`EP-12`; ejecuta aquí la parte de `project_member` de `ST-04`/`ST-06`), transferencia de propiedad, bloqueo `FOR UPDATE` contra último `owner` | M |
| AP-014 | P0 | CRUD WBS, responsable, colaboradores y hechos | RF-04, RF-05 | AP-013 | Grupos, hojas, hitos, `sortKey` fraccional, responsable principal, colaboradores, `estimatedEffortMinutes`, hechos y trabajo restante. Controles: base de inputs/WBS y metadatos AP-014.1 antes de AP-018; cierre de persistencia con motor AP-021. **En curso**, no cerrado por entregar la base | L |
| AP-015a | P0 | Shell web **C · Asserta** e inicio personal | RF-31, RNF-07, RNF-08 | AP-009, AP-011a, AP-013 | Navegación editorial C claro/oscuro, mis tareas sin fuga, 7 estados obligatorios, responsivo móvil `< 760 px`; cierre visual de `AP-002b` y verificación Safari/Firefox del shell (`P-30`); **reconciliación previa de las divergencias mockup↔especificación** ([registro P1-10](f0/AP-006-registro-auditoria.md)) | M |
| **AP-015b** | **P1** | Preferencias de usuario versionadas en servidor (`RF-34`) | RF-34, RNF-01, RNF-08 | AP-015a, AP-008, AP-011a | `user_preference` + `user_view_preference` (`schemaVersion`), globales y por proyecto/vista, columnas/orden, zoom proyecto, reset, adaptación viewport; `AT-24`, `ST-23` | S/M |

## F2 — Motor y vistas

| ID | Prioridad | Historia/tarea | Requisitos | Depende de | Aceptación | Tam. |
|---|---|---|---|---|---|---|
| AP-016 | P0 | Motor calendario civil e isomorfía | RF-09, RNF-10, RNF-11 | AP-004, AP-007 | Sin `Temporal`; `B`/`Bend`/`dateOf`/`todayIn`, horizonte 10 años; excepciones, DST/bisiesto y zona proyecto; fixtures de `kind: calendar` y `PR-12` de calendario Node/Chromium byte a byte; propiedades `fast-check` con oráculo ingenuo independiente; microbenchmark de calendario (semilla fija, calentamiento, N ≥ 30, hardware/versiones, p50/p95). Motor completo y benchmark 1.000/2.000 en `AP-019`; grafos en `AP-018`/`AP-019`/`AP-027`; revisión humana de casos dorados pendiente | L |
| AP-017 | P0 | Editor calendarios inmutables versionados | RF-09, RF-32 | AP-016, AP-012, AP-013 | Instantáneas sin `validFrom`; cambiar versión de proyecto muestra preview de impacto antes de confirmar (`P-04`) | M |
| AP-018 | P0 | Validación DAG/WBS | RF-04, RF-08 | AP-014 (base de inputs/WBS), AP-016 | Kahn, 25 códigos `ValidationError`, ciclos (incl. manuales) y vínculos sobre grupos rechazados; propiedades `fast-check` de grafos hasta 1.000 nodos con oráculo independiente | M |
| AP-019 | P0 | Forward scheduling, clases y conflictos (`D-08`) | RF-08, RF-10 | AP-016, AP-018 | `AUTO`/`MANUAL`/`FACT_RUNNING`/`FACT_DONE`, 4 ecuaciones, lags, `schedule_conflict`, `PR-01..08`, `PR-10`, `PR-11`; microbenchmark del motor completo 1.000 tareas/2.000 vínculos ≤ 50 ms p95 antes de `AP-022` (semilla fija, calentamiento, N ≥ 30, hardware/versiones, p50/p95) | L |
| AP-020 | P0 | Rollup de grupos y progreso | RF-04, RF-05, RF-10 | AP-019 (base forward) | Fechas y progreso sobre hojas descendientes (esfuerzo estimado o duración, sin mezclar); hitos y árboles profundos | M |
| AP-021 | P0 | API `preview`/`commit`, conflictos y concurrencia | RF-07, RF-10, RNF-06 | AP-017, AP-019, AP-020, AP-012 | Reconocimiento obligatorio `acknowledgedConflicts` (`422`), `expectedRevision` (`409`), idempotencia, `preview_mismatch`, auditoría (`ST-22`) | L |
| AP-022 | P0 | Renderizador Gantt propio virtualizado (`ADR-002`) | RF-06, RNF-03, RNF-07 | AP-003, AP-014, AP-021 | Virtualización vertical+horizontal, 2.000 vínculos indexados, WBS, hitos, conflictos, panel `ResizeObserver`, C · Asserta, ≤ 3 s / ≥ 45 fps; prueba con NVDA/VoiceOver del Gantt (`P-31`) | L |
| AP-023 | P0 | Interacción Gantt, drag/resize y vínculos | RF-07, RF-08, RNF-03, RNF-07 | AP-021, AP-022 | Drag/resize con motor isomórfico (≤ 100 ms p95 E2E), edición vínculos, teclado/formulario, cancelar no persiste y error revierte; medición E2E real (puntero + motor + pintura) reproducible con script versionado | L |
| AP-024 | P0 | Vista tabla y filtros no destructivos | RF-11, RF-22 | AP-014, AP-021 | Edición inline, columnas configurables, filtros sin mutar plan, misma revisión que Gantt, filtrado económico server-side | M |
| AP-025 | P0 | Vista Kanban con diálogo de impacto (`CH-03`) | RF-12 | AP-014, AP-024 | Mover tarjeta actualiza estado; si registra hechos con impacto exige confirmación por preview/commit (`P-23`); los hitos solo admiten `pendiente`/`completada` (no se pueden soltar en En curso/Bloqueada); teclado accesible | M |
| AP-026 | P0 | Exportación CSV básica autorizada | RF-22, RNF-02 | AP-024, AP-011a | Filtros efectivos y permisos vigentes, neutralización de fórmulas (`ST-17`), prueba de revocación (`ST-07`) | S |
| AP-027 | P1 | CPM v1.1 y holguras | RF-15 | AP-019, AP-020 | Backward pass con 4 tipos, anclas manuales, `FACT_DONE` excluida, `criticalReason`, `PR-09` con oráculo | L |
| AP-028 | P1 | Baselines inmutables y comparación | RF-16 | AP-020, AP-021 | Snapshot inmutable con `engineVersion` y `calendarVersionId`; deltas y overlay en Gantt (criticidad cuando `AP-027` esté listo) | L |
| AP-029 | P0 | Invalidación de vistas (SSE/polling) y concurrencia | RNF-06, RF-11, RF-12 | AP-021, AP-022, AP-024, AP-025 | SSE autorizado (sin datos sensibles) + fallback polling 15–30 s (`P-08`), `409` visible, reconexión y corte al revocar (`ST-07`) | M |

## F3 — Colaboración, cartera y gate de piloto

| ID | Prioridad | Historia/tarea | Requisitos | Depende de | Aceptación | Tam. |
|---|---|---|---|---|---|---|
| AP-030 | P1 | Comentarios y menciones | RF-25 | AP-014, AP-011a, AP-012 | Sanitización XSS (`ST-17`), menciones solo con acceso, enlaces HTTPS sin descarga server-side, aviso privacidad `R-08` | M |
| AP-031 | P1 | Worker persistente (`pg-boss`) y jobs | RF-26, RF-30, RNF-09, RNF-14 | AP-012, AP-007 | Leases, dedupe, retry con jitter, DLQ, cancelación, reautorización al ejecutar (`ST-07`) y recuperación tras caída | L |
| AP-032 | P1 | Notificaciones in-app y preferencias | RF-26 | AP-030, AP-031 | Asignación/mención/vencimiento/cambio relevante; sin duplicados lógicos; leído y sin fuga al revocar (`AT-11`) | M |
| AP-033 | P1 | Plantillas versionadas | RF-27 | AP-021, AP-028 | Crear e instanciar con remapeo de IDs/calendario/fechas; nunca copia miembros, grants, horas, costes ni secretos (`ST-12`) | M |
| AP-034 | P1 | Cartera y salud determinista | RF-17 | AP-020, AP-028, AP-011b | Indicadores con motivos y visibilidad (`P-13`), filtros, próximos hitos y agregados exactos del plan | M |
| **AP-056** | **P1** *(P-17)* | Historial funcional por tarea y proyecto (`RF-33`) | RF-33, RF-14 | AP-011a, AP-012, AP-014, AP-022, AP-024 | Proyectado desde `audit_event`, paginación por cursor, filtros, filtrado económico server-side, `404` tras revocación (`AT-20`) | M |
| **AP-057** | **P0** *(CH-14)* | Revisión de seguridad del piloto | RNF-01, RNF-02, RNF-12, RNF-13 | AP-005, AP-011b, AP-012, AP-021, AP-026, AP-029 | Threat model actualizado; **solo `ST` sobre funcionalidades presentes en el piloto**: `ST-01..06`, `ST-08`, `ST-11`, `ST-13`, `ST-19`, `ST-20`, `ST-22`, `ST-23`, y de `ST-07`/`ST-09`/`ST-17` únicamente las partes de SSE, descargas y CSV (`AP-026`, `AP-029`); `ST-10`, `ST-12`, `ST-14`, `ST-15`, `ST-16`, `ST-18`, `ST-21` (lo cubre `AP-058`) y el resto de `ST-07/09/17` (comentarios, costes, plantillas, importación, conectores, exportación avanzada) quedan en `AP-051` (v1); SCA/SBOM/secret scan, 0 hallazgos altos/críticos abiertos | M |
| **AP-058** | **P0** *(CH-14)* | Entorno piloto, backup y restauración ensayada | RNF-04, RNF-05, RNF-13 | AP-007, AP-008, AP-005 | Entorno aislado UE y TLS (`P-08`), backup cifrado y restauración verificada (`ST-21`, conteos e `inputHash`, `P-07/36`) | M |
| AP-035 | P0 | Validación core y go/no-go de piloto | RF-01, RF-03, RF-06, RF-10, RF-13, RNF-07 | AP-023, AP-024, AP-025, AP-026, AP-029, AP-057, AP-058 | UAT sintético y smoke en tenant autorizado; pruebas P0 y seguridad piloto verdes; aprobación humana | M |

## F4 — Recursos, horas y costes

| ID | Prioridad | Historia/tarea | Requisitos | Depende de | Aceptación | Tam. |
|---|---|---|---|---|---|---|
| AP-036 | P1 | Recursos humanos/virtuales y ausencias | RF-18 | AP-017, AP-010, AP-011a | Recurso 1:1 sin duplicar, calendario/ausencia con `reasonCode` mínimo (sin salud), capacidad diaria exacta | M |
| AP-037 | P1 | Asignaciones de esfuerzo total y distribución | RF-19 | AP-021, AP-036 | Nunca altera `estimatedEffortMinutes` (`AT-22`), modo único «esfuerzo total» (`P-12`), mayor resto (`DIST-01..06`) | L |
| AP-038 | P1 | Carga multi-proyecto y sobrecarga | RF-18, RF-19 | AP-037, AP-011a | Heatmap diario/semanal, sobrecarga visible sin reprogramar, privacidad de proyectos restringidos (`AT-08`) | L |
| AP-039 | P1 | Registro y aprobación de horas | RF-20 | AP-036, AP-014, AP-011a, AP-012 | Recurso 1:1 automático (`E-19`), borrador/envío/aprobación/reapertura auditada, minutos positivos | L |
| AP-040 | P1 | Tarifas congeladas y costes exactos | RF-21 | AP-039, AP-037 | Exclusion constraint de vigencia, snapshot al aprobar, `HALF_UP` por entrada en `DECIMAL` (`COST-01..08`), «coste incompleto» (`P-10/11`), `ST-10` | L |
| AP-041 | P1 | Presupuesto e informes de coste | RF-21, RF-17 | AP-040, AP-034 | Real/estimado, presupuesto y desviación; `financial.read`/`write` separados (`ST-09`) | M |

## F5 — Importación, exportación e integraciones

| ID | Prioridad | Historia/tarea | Requisitos | Depende de | Aceptación | Tam. |
|---|---|---|---|---|---|---|
| AP-042 | P1 | Parser y staging de importación CSV/XLSX | RF-23, RNF-11 | AP-021, AP-031 | Límites 10 MB / 10.000 filas, sin macros/fórmulas/ZIP bomb (`ST-14`), errores por fila incl. ciclos y grupos | L |
| AP-043 | P1 | Preview y commit atómico de importación | RF-23, RNF-06 | AP-042 | Preview con expiración, revisión e idempotencia; lote inválido escribe 0 filas (`AT-10`) | M |
| AP-044 | P1 | Exportación XLSX y JSON versionado | RF-24 | AP-026, AP-031, AP-041 | Esquema versionado, permisos, neutralización de fórmulas (`ST-17`), TTL 24 h y descarga reautorizada (`ST-07`) | M |
| AP-045 | P1 | Exportación PDF y PNG local en worker | RF-24, RNF-02 | AP-022, AP-031, AP-044 | Render local `playwright` aislado (`P-19`), paginado PDF y límites PNG, sin proveedor externo, pruebas visuales | L |
| AP-046 | P1 | Configuración segura de conectores | RF-30, RNF-14 | AP-031, AP-011a, AP-005 | Secret refs en gestor de secretos, egress allowlist, sin SSRF (`ST-15`), auditoría, desactivar y DLQ | M |
| AP-047 | P1 | Teams Workflows (modo tenant prioritario) | RF-28, RNF-14 | AP-032, AP-046 | PoC SP previa (`P-22`), prohibido `Anyone` sin aceptación IT+Seguridad, co-owners, Adaptive Card mínima, `AT-13` | M |
| AP-048 | P1 | Jira Cloud OAuth 3LO y vínculo/import selectivo | RF-29, RNF-14 | AP-046, AP-043 | `unique(projectId, cloudId, issueId)`, `linkOnly` por defecto, `metadata` solo con audiencia declarada (`P-21`), cero escritura (`ST-16`) | L |
| AP-049 | P1 | Jira sincronización y reconciliación | RF-29, RF-30, RNF-14 | AP-048 | Polling 15 min + refresh, rotación atómica de token, `Retry-After`, pérdida de acceso purga caché (`AT-14`) | L |
| AP-050 | P1 | Observabilidad y panel de operaciones | RF-30, RNF-09 | AP-031, AP-046, AP-049 | Logs `pino` sanitizados (`ST-20`), métricas latencia/cola/`preview_mismatch`, alertas y redrive DLQ auditado | M |

## F6 — Calidad y lanzamiento v1 (`P1` gate de release v1, `CH-14`)

| ID | Prioridad | Historia/tarea | Requisitos | Depende de | Aceptación | Tam. |
|---|---|---|---|---|---|---|
| AP-051 | P1 | Suite completa de seguridad y privacidad v1 | RNF-01, RNF-02, RNF-12, RNF-13 | AP-035, AP-041, AP-045, AP-047, AP-049 | `ST-01..23`, DAST en staging autorizado, SBOM, 0 hallazgos altos/críticos sin excepción formal | L |
| AP-052 | P1 | Rendimiento E2E y accesibilidad v1 | RNF-03, RNF-07, RNF-08 | AP-035, AP-038, AP-045 | Dataset referencia + SLOs `ADR-002`/`RNF-03` (`ST-18`), Safari/Firefox (`P-30`), NVDA/VoiceOver (`P-31`), `AT-16` | L |
| AP-053 | P1 | Infraestructura producción, PITR y restore | RNF-04, RNF-05, RNF-09, RNF-13 | AP-007, AP-050, AP-051 | Staging/prod UE aislados (`P-08`), TLS, RPO ≤ 4 h / RTO ≤ 8 h ensayados (`P-07/36`, `ST-21`), rollback probado (`AT-17`) | L |
| AP-054 | P1 | E2E y UAT integral de v1 | RF-15..29, RF-33, RF-34 | AP-015b, AP-033, AP-034, AP-041, AP-045, AP-047, AP-049, AP-051, AP-052, AP-056 | Flujos completos por roles, integraciones en sandbox/tenant autorizado, firma de sponsor | L |
| AP-055 | P1 | Documentación, operación y release v1 | RNF-04, RNF-05, RNF-10, RNF-13 | AP-053, AP-054 | Manuales, runbooks, evidencias ENS aplicables (sin declarar cumplimiento), ADR actualizados, release notes y smoke prod | M |

## Definition of Ready y Definition of Done
- **DoR:** requisito v1.1, criterios verificables, dependencias y ADR aplicables aprobados (o bloqueos no críticos registrados), mocks C · Asserta / contrato, datos sintéticos, riesgos y plan de pruebas. Dividir tickets `L` en subtareas revisables.
- **DoD:** diff mínimo, tests positivos/negativos, lint/typecheck/CI verde, migración compatible, autorización y auditoría server-side, trazabilidad actualizada, revisión independiente y aprobación humana.


Seguimiento AP-012 (2026-12-03): [entrega técnica](f0/AP-012-entrega.md) y [plan revisado](f0/AP-012-plan.md); 250 pruebas PostgreSQL de integración, historial económico y auditoría/outbox verificados. En revisión; no cierre corporativo de P-34/P-35 ni merge por agente.


Seguimiento AP-013 (2026-12-03): [entrega técnica](f0/AP-013-entrega.md) y [plan](f0/AP-013-plan.md). P-27 resuelta por instrucción expresa del usuario y verificada con PostgreSQL;274 integración,407 unitarias,328 seguridad,20 Chromium. En revisión; sin merge por agente. Preview y cambios de fechas/calendario con impacto se completan en AP-017/AP-021.


Seguimiento AP-014.1 (2026-12-03): [entrega](f0/AP-014-entrega.md), [plan](f0/AP-014-plan.md). P-28 resuelta expresamente por el usuario. Base verificada:514 unitarias,435 seguridad,292 PostgreSQL,22 E2E. [PR #16](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/16) abierta; CI de implementación 84ffb0b [verde](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/47077945191). AP-014 sigue En curso; AP-018 consume la base de contratos/WBS para construir el motor que permitirá cerrar su persistencia con AP-021. No se eliminan criterios ni se altera el alcance funcional aprobado.


Seguimiento AP-018 (2026-12-03): [plan](f0/AP-018-plan.md), [entrega](f0/AP-018-entrega.md).24 validaciones previas, catálogo25 y checker posterior de horizonte; Kahn determinista y WBS iterativa.596 unitarias/72 fixtures futuros omitidos,2 isomorfía Node/Chromium. Sin cálculo de fechas/rollup/CPM; AP-019 conecta horizonte sobre sus posiciones. AP-014 sigue abierto hasta persistencia con AP-021.

[PR #17](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/17) de AP-018 abierta para revisión humana; CI de implementación/corrección13d174b [verde](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/47087479058). Fallo inicial de carga TypeScript nativa documentado y corregido sin relajar controles; prueba arquitectónica nativa y benchmark verificados.


Seguimiento AP-019 (2026-12-03): [base forward y evidencia](f0/AP-019-entrega.md), [plan](f0/AP-019-plan.md).681 pruebas/53 fixtures futuros omitidos,3 isomorfía,98.25% ramas focalizadas. Pipeline actual1000/2000 p95=40.2035ms tras correcciones medidas, sin cambiar gate50ms/dataset; se repite con rollup AP-020 antes de AP-022. AP-019 sigue En curso, sin retirar criterios ni declarar motor/CPM completo; AP-020 consume la base forward y no espera cierre del benchmark integrado.

Seguimiento AP-020 (2026-12-04): [rollup y gate integrado](f0/AP-020-entrega.md), [plan](f0/AP-020-plan.md).701 pruebas/45 omitidas,4 isomorfía y100% ramas focalizadas. Gate AP-019 integrado1000 filas/2000 vínculos p95=33.4762ms,exit0; medidas fallidas/variabilidad registradas. AP-019/AP-020 técnicamente en revisión, CI pendiente. AP-014 permanece abierto; siguiente AP-017/AP-021.

Seguimiento AP-017.1 (2026-12-04): [plan](f0/AP-017-plan.md), [base API y evidencia](f0/AP-017-entrega.md). Administración de instantáneas completas con permisos de plataforma, expectedVersion409 y auditoría/outbox atómicos. AP-017 sigue En curso: editor visual y aplicación de versión al proyecto con preview/commit AP-021 pendientes. P-04 no aprobada; sin datos reales. PR19 de AP-020 integrada externamente en065666e; el agente no hizo merge. No se espera ni sigue CI por instrucción expresa.

Seguimiento AP-021 (2026-12-04): [plan](f0/AP-021-plan.md), [entrega](f0/AP-021-entrega.md), [OpenAPI](api/plan.openapi.json). Preview/commit servidor y persistencia AP-014 verificados localmente:765 pruebas/45 omitidas,499 seguridad,321 PostgreSQL; revisión/idempotencia/ack/recibos y rollback final con sesiones e historial. Benchmark1000/2000 servicio+DB final p95=890.4514ms con umbral2s intacto; fallos previos conservados. AP-014 y AP-021 en revisión técnica/humana, sin declarar UX de Gantt completa. AP-017 conserva editor visual/P-04 real; cambio de calendario con impacto conectado. Siguiente AP-015a/AP-022/AP-024. No esperar ni seguir CI.

Seguimiento AP-015a (2026-12-04): [entrega y evidencia](f0/AP-015a-entrega.md), [plan](f0/AP-015a-plan.md), [reconciliacion P1-10](f0/AP-015a-reconciliacion.md). Shell C e inicio personal autorizado;774 unitarias/45 fixtures futuros omitidos,508 seguridad,325 PostgreSQL y6 home finales,19 OIDC/Graph,33 shell Chromium/Firefox/WebKit,8 Next; exit0. Capturas sinteticas versionadas. AP-015a En curso hasta D-F0-8/P-30 y asignado AP-038, sin aprobar gates humanos; preferencias AP-015b y Gantt AP-022/AP-024 pendientes. No esperar ni seguir CI.

[PR #23 AP-015a](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/23) abierta hacia main, implementacion fa87be4. No se ha hecho merge ni seguido CI.
