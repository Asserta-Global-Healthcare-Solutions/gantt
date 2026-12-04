# AP-014.1 — Base WBS y metadatos de tareas

Actualización2026-12-04: [AP-021](AP-021-entrega.md) conecta y verifica persistencia de creación/archivo/restauración/WBS/hechos/fechas/rollup mediante preview/commit autoritativo. AP-014 pasa a revisión técnica/humana; la entrega parcial y evidencia histórica siguientes describen el estado del2026-12-03. No se da por implementada la UX del Gantt ni aprobadas decisiones corporativas.

2026-12-03. RF-04/RF-05/RF-13/RF-14; RNF-01/06/10/11. Rama feat/AP-014-task-domain, worktree C:/repositorios/gantt/wt/ap014. Base main56a87d8 (PR15 fusionada externamente por BilalGates, API verificada). Plan revisado bajo autorización permanente de AGENTS.md. [PR #16](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/16) abierta para revisión humana. CI de implementación 84ffb0b [47077945191](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/47077945191) success en quality/supply-chain/database/e2e. El commit posterior solo registra esta evidencia; no se atribuye a ese commit la CI anterior. Sin merge ni despliegue por el agente.

**AP-014 permanece abierto.** Se entrega su base de contratos/operaciones WBS, consulta, metadatos y reordenación sin impacto. La persistencia de creación/archivo, jerarquía, hechos, fechas y rollup se conecta tras AP-018..021. No se declaran completos RF-04/RF-05 ni los25 errores globales del motor; no se crean fechas ficticias para adelantar el cierre.

## Archivos y comportamiento

- [Contratos](../../packages/contracts/src/tasks.ts): TaskModel, TaskPatch y operaciones sin fechas calculadas aportadas por cliente. Enums compartidos con dominio, schema DB y API, sin cambiar sus valores.
- [Dominio](../../packages/domain/src/tasks.ts): crear/editar/mover/archivar/restaurar en memoria, IDs estables, grupos/hojas/hitos, padre válido y sin ciclos, archivo que preserva datos/estimados. Reapertura borra actualFinish; hechos≤today, fechas civiles, hitos0, completada100 y pares restantes coherentes. Devuelve requiresPreview cuando afecta derivados; no programa fechas o rollup.
- [Orden](../../packages/domain/src/fractional-order.ts): cadenas ASCII fraccionales exactas, orden C y desempate por ID; sin floats. Si un intervalo heredado se agota, renormaliza solo hermanos preservando IDs/orden. Propiedad fast-check contra oráculo de arrays,100 secuencias de hasta150 inserciones; recorrido iterativo de3000 grupos. No es benchmark del motor ni valida todo DAG.
- [Permisos](../../packages/authorization/src/tasks.ts): P-28 resuelta expresamente por el usuario: miembro responsable/colaborador puede editar solo estado/progreso; sin fechas, dependencias, estimado ni relaciones propias. Viewer sigue solo lectura aunque figure como colaborador. Owner/manager editan metadatos/estructura, sujeto a coherencia y preview. Relaciones no conceden project.read ni asignaciones de esfuerzo.
- [Servicio DB](../../packages/database/src/queries/tasks.ts) y [composición](../../apps/web/server/tasks/service.ts): identidad de sesión, snapshot actual y bloqueos org NO KEY UPDATE→actor→proyecto→tareas/referencias. Nuevos responsables/colaboradores activos y con acceso bajo bloqueo; revisión409 y mutación+auditoría+outbox atómicos. Si cambia un permiso de edición de un miembro por sus relaciones, revoca sus sesiones opacas en la misma transacción. Un fallo tardío revierte también relaciones y sesiones.
- [Handlers](../../apps/web/server/tasks/handlers.ts): sesión/Graph, Origin/CSRF, JSON cerrado16KiB, UUID canónicos, errores sanitizados/no-store. Sin actor, permisos, sortKey o fechas calculadas desde body.
- Migración0008 solo amplía la función de catálogo audit con sortKey/collaboratorIds como metadatos sin valores; usuarios añadidos/retirados se registran como IDs. Sin tablas nuevas ni relajación de CHECK/permisos. Dependencias solo enlaces workspace web→domain/contracts y domain→contracts/engine existentes.

## Conflictos preservados entre revisiones

La revisión detectó que un incremento por metadatos podía ocultar conflictos de schedule_conflict al consultar la revisión nueva. [carryProjectConflicts](../../packages/database/src/queries/revision-conflicts.ts) conserva el histórico y copia solo los conflictos vigentes sin modificar claves, datos, actor o instante de reconocimiento. INSERT SELECT preserva precisión de PostgreSQL; no inventa reconocimiento ni recalcula restricciones. La escritura comparte transacción con la mutación, después del guard de impacto. Conectado a tareas y a los tres puntos de incremento de proyectos AP-013 (bump, patch y archivo/restauración), sin refactor general.

Prueba real: revisión5→11 mediante metadatos, reordenación, proyecto, membresía, archivo y restauración; todas conservan la misma clave/datos y acknowledged_at .123456, y la revisión original sigue intacta. El listado devuelve conflictos vigentes con estado de reconocimiento; no datos económicos.

## API disponible y guardas

Prefijo /api/v1:

| Método/ruta | Contrato |
|---|---|
| GET /projects/:id/tasks | revision de proyecto, tareas activas en preorden WBS y conflictos vigentes |
| GET /projects/:id/tasks/:taskId | revision de proyecto y task con su propia revisión; detalle archivado legible |
| PATCH /projects/:id/tasks/:taskId | expectedRevision y campos cerrados; solo guarda cambios sin impacto de motor |
| POST /projects/:id/tasks/:taskId/move | expectedRevision,parentId,beforeId explícitos; solo persiste si no cambia padre ni derivados |

Hechos/clase, fechas/duración, archivo o cambio de padre requieren preview. Estado/progreso/estimado con ancestros requieren rollup; no se guardan por esta ruta. En un registro hoja sin grupos pueden guardarse cambios de estado/progreso que mantengan clase/hechos y coherencia. La autorización P-28 no invalida contrato1.1.1: transición que necesite hechos devuelve error o PLAN_PREVIEW_REQUIRED; no inventa fechas. No hay endpoints de creación/archivo que simulen éxito antes de disponer del motor. Las operaciones puras preparan esa integración.

## Evidencia real

| Comando | Resultado | Exit |
|---|---|---|
| pnpm install --frozen-lockfile | Correcto, sin versiones externas nuevas |0|
| pnpm lint / pnpm typecheck | ESLint/Prettier y TypeScript estricto |0|
| pnpm test |514 pasados;102 fixtures futuros del motor omitidos |0|
| pnpm test:security |435 pasados; nueva política/HTTP/dominio incluidos |0|
| pnpm test:integration |292/292 PostgreSQL17.11 real;18 AP-014 nuevos |0|
| pnpm build |Next16.4.6 productivo con rutas de tareas |0|
| pnpm test:e2e |5/5 Chromium Next productivo, incluye nuevas rutas sin bypass |0|
| pnpm test:auth:e2e |17/17 Chromium con OIDC/Graph locales, handlers y DB reales |0|
| pnpm db:generate |Sin drift de tablas;0008 custom |0|
| pnpm audit --audit-level=low |0 vulnerabilidades conocidas |0|
| pnpm license:check |418 paquetes/13 licencias |0|
| pnpm sbom --sbom-format cyclonedx --out test-results/ap014-sbom.cdx.json |Generado tras E2E |0|

Pruebas positivas/negativas: P-28 responsable/colaborador, viewer/no asignado, proyecto/tarea ajenos404, referencias desconocidas o inaccesibles422, sesiones revocadas, no sobrescritura de estimado, archivo solo lectura, reordenación y rebalanceo heredado, fechas IANA de servidor, guard de rollup/plan, errores sanitizados, UUID normalizados y duplicados. Barreras observadas en pg_stat_activity: dos revisiones concurrentes dan un éxito/un409, y un destinatario desactivado antes de liberar su fila es rechazado sin cambios. Trigger de fallo tardío en outbox revierte texto, colaboradores, revisión, sesiones y evidencia de éxito.

Entorno sintético previo asserta-ap012-verify puerto55433, .env ignorado reutilizado; bases temporales aleatorias por suite. Contenedores/volúmenes anteriores y checkout raíz preservados. Suites Playwright ejecutadas en serie para conservar sus artefactos.

Intento inicial de unitarias:23 fallidas/9 pasadas porque el helper comparaba el Error completo con taskId=null aunque el error correcto incluía su tarea. Se corrigió para comprobar clase, código y mensaje, sin relajar validación;33 pruebas de dominio finales pasadas. La normalización de colaboradores ajenos y el cierre de campos derivados de grupo fueron hallazgos de revisión corregidos y cubiertos. No se atribuye éxito a intentos fallidos ni se afirma una ejecución roja anterior del hallazgo de conflictos.

## Revisión, límites y rollback

Revisión separada del autor, **no independiente**: permisos de campos, referencias, coherencia, no pérdida de esfuerzo, orden, transacciones, sesiones y conservación de conflictos. Hallazgos corregidos y verificados con las pruebas citadas; revisión humana de PR pendiente. No UI nueva: capturas no aplican. Lecturas tienen punto de autorización consistente con snapshot repetible; no se promete cancelar lecturas ya en curso. Bloqueo conservador por org y carga del conjunto WBS se medirán en AP-052; no se declara SLO aquí.

AP-014.1 no implementa programación, distribución, rollup ni validación global25/DAG, ni API preview/commit. No hay borrador persistente. AP-018 depende de esta base de inputs/WBS, no del cierre de la persistencia que necesita AP-021. Se conserva el alcance completo de AP-014 y su estado En curso. Sin aprobar P-04/P-15/P-34/P-35 ni declarar cumplimiento ENS.

Rollback de código preserva datos/historial y sesiones revocadas. La función0008 amplía vocabulario seguro y puede conservarse con código anterior; sin down destructivo. Mantener el arrastre de conflictos al revertir metadatos para evitar reintroducir la pérdida de visibilidad. Siguiente AP-018 (validación global sobre esta base) y AP-017; después AP-019/020/021 y cierre de AP-014.
