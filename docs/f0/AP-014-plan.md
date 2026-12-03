# AP-014 — Base WBS, metadatos y hechos: plan crítico

2026-12-03. RF-04/RF-05/RF-13/RF-14; RNF-01/06/10/11. Base origin/main56a87d8 (PR15 integrada externamente); worktree ap014, rama feat/AP-014-task-domain. Plan revisado bajo autorización permanente de AGENTS.md. Sin merge ni despliegue por el agente.

## Dependencia y alcance exacto de esta entrega

AP-014 antecede a AP-018/019/020/021, pero crear/mover una tarea, cambiar hechos o progreso con grupos exige sus fechas/rollup autoritativos. task.computed_start/end son NOT NULL y ADR-003 prohíbe un motor paralelo. Se ejecuta la base AP-014.1: contratos, CRUD WBS puro en memoria, fechas/estados/hechos coherentes, orden fraccional, autorización P-28, API de consulta/metadatos y reordenación sin impacto. Persistencia de operaciones de plan se conecta con AP-021 después de AP-018..020. AP-014 permanece abierto, sin retirar criterios ni introducir borrador persistente.

No se crean fechas ficticias ni se relajan columnas/validaciones. Resultados puros con requiresPreview preparan operaciones para el motor; solo el servidor decide si la mutación conservadora no afecta derivados. Estado/progreso que necesite hechos, rollup o conflictos no se guarda por la ruta de metadatos.

## Fuentes, decisiones y archivos

Leer README/AGENTS/estado, RF04/05/13/14, modelo05, ADR003/004/008/009, contrato1.1.1 (§4.1/8), AP013 y calendarioAP016. P-28 resuelta expresamente por el usuario: «Editar estado y progreso; sin fechas, dependencias ni esfuerzo estimado; horas propias según RF-20». Aplicada a miembros responsables/colaboradores con acceso; no concede acceso a lectores ni horas de terceros. RF-20 permanece en AP-039.

contracts/tasks: DTO de tarea/operaciones/políticas sin campos calculados aportados por cliente. domain/tasks y fractional-order: operaciones inmutables crear/patch/mover/archivar/restaurar, identidades estables, tipos task/group/milestone, validaciones de hechos≤today y reapertura que borra actualFinish explícitamente en diff, sin alterar esfuerzo no solicitado. Claves ASCII deterministas con orden C, sin floats; si claves heredadas no dejan intervalo, renormalizar solo hermanos conservando IDs/orden. Ciclos, padre inexistente/no grupo/archivado y pérdida implícita de hijos rechazados; archivo conserva filas y esfuerzo.

authorization/tasks: política de campos cerrada; owner/manager metadatos/estructura, miembro responsable/colaborador solo estado/progreso; viewer siempre lectura. database/tasks: políticas y operaciones puras inyectadas por composición server-side (A3). Bloqueos org NO KEY UPDATE→actor→proyecto→tareas/referencias, snapshot actual, expectedRevision409, auditoría/outbox en transacción, fallos tras rollback sin éxito. Referencias nuevas activas y con acceso bajo bloqueo; responsable/colaboradores no son asignaciones de esfuerzo.

apps/web/server/tasks: composición de dominio/motor de calendario solo para todayIn/fechas civiles, JSON estricto y limitado, sesión/Graph/Origin/CSRF. Rutas /api/v1/projects/:id/tasks y /:taskId, y movimiento explícito. Consulta no carga economía y filtra archivadas en listado; detalle accesible conserva historial. Migración solo para catálogo de audit si hacen falta sortKey/collaboratorIds como metadatos; sin versiones nuevas externas. Sin UI en esta entrega.

## Invariantes, riesgos y pruebas

No recalcular programación o progreso de grupos fuera del motor; no recibir computedStart/end/inputHash/actor/capabilities en JSON. Archivos/estimados se conservan; no DELETE físico. No autoasignación de permisos mediante responsable/colaborador: toda lectura/escritura revalida project.read y rol. P-28 no invalida contrato1.1.1: hitos solo pendiente/completada, completada100, hechos no futuros, pares restantes coherentes y reapertura sin fin real antiguo.

Unitarias: todas las transiciones y rechazos, inmutabilidad, fechas bisiestas, WBS profunda/cíclica, sort keys antes/entre/después y rebalanceo heredado, propiedades fast-check. Matriz negativa P28 (viewer, no asignado, admin, archivado, campos ajenos). PostgreSQL real: metadatos/revisión, referencias cruzadas/inactivas, rollback/outbox, reordenación IDs, grupos y hechos con PLAN_PREVIEW_REQUIRED, acceso revocado. HTTP: esquemas estrictos, CSRF, origen,404/403/409/422, no fuga; E2E de producto con OIDC/Graph locales y Next productivo. Lint/typecheck/unit/security/integration/build/Drizzle/lock/audit/licencias/SBOM, suites Playwright en serie. Revisión separada del autor, no independiente.

## Continuidad

La base de contratos/operaciones AP-014.1 habilita la entrada de AP-018; su validación global de25 errores y DAG no se declara implementada aquí. AP-017 puede trabajar con la base ya integrada de AP-013. Se conserva el cierre completo de AP-014 para la integración con preview/commit. Preguntas externas pendientes P15/P04/etc no se aprueban por inferencia.


## Revisión separada y resultado

Revisión separada del autor, no independiente. Corregidos y verificados: no ordenar colaboradores de tareas ajenas al editar una; cierre de campos derivados también al crear un grupo; DTO diferencia revisión de proyecto y tarea; UUID normalizados antes de permisos/duplicados; sesiones de miembros revocadas si cambia su permiso de edición por responsabilidad/colaboración. Barreras PostgreSQL observadas para dos ediciones concurrentes y sustituto desactivado mientras se espera su fila.

Hallazgo D-08: una revisión nueva por metadatos podía dejar los conflictos fuera de la revisión vigente. carryProjectConflicts conserva filas anteriores y copia sus claves/datos/reconocimientos exactos con INSERT SELECT dentro de la misma transacción, solo después de comprobar ausencia de impacto de plan. Se conecta también a los incrementos de revisión AP-013. Se verifica a través de siete revisiones, incluso archivo/restauración y cambio de miembros, preservando microsegundos de PostgreSQL. No reconoce conflictos nuevos ni calcula fechas.

La entrega sigue siendo AP-014.1; el ticket AP-014 no se cierra. [Entrega y evidencia](AP-014-entrega.md). Sin UI, motor paralelo ni borrador persistente.
