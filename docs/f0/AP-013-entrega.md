# AP-013 — Proyectos, visibilidad y membresías

2026-12-03. RF-03/RF-13/RF-14; RNF-01/RNF-06/RNF-11; ST-01/04/06/11/13 en la superficie de proyectos. Rama feat/AP-013-projects-memberships, worktree C:/repositorios/gantt/wt/ap013. Base main ac75a82: PR #14 fusionada por BilalGates (API GitHub verificada). Plan revisado bajo autorización permanente de AGENTS.md. [PR #15 abierta](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/15); CI de implementación d24ab0f [47066209693](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/47066209693) success en quality/supply-chain/database/e2e; revisión humana pendiente. El commit posterior registra solo esta evidencia documental. Sin merge ni despliegue por el agente.

Archivos principales: [contratos](../../packages/contracts/src/projects.ts), [política](../../packages/authorization/src/projects.ts), [servicio DB](../../packages/database/src/queries/projects.ts), [handlers](../../apps/web/server/projects/handlers.ts), [composición](../../apps/web/server/projects/service.ts), rutas bajo apps/web/app/api/v1/projects y [pruebas PostgreSQL](../../tests/integration/projects.test.ts).

## Cambio e invariantes

- API /api/v1 con sesión opaca, comprobación Graph, Origin/CSRF, JSON cerrado de4KiB, actor/correlación de servidor, respuestas no-store y errores sanitizados. UUID y revisión validada;409 visible,404 inaccesible y403 prohibido legible. No identidad ni roles desde cabeceras/body.
- Servicio DB con políticas inyectadas desde servidor; database solo importa contracts. Calendario civil AP-016 compartido para fecha laboral, fechas reales y horizonte. Enlace workspace web→scheduling-engine; ninguna versión externa nueva.
- Creación exige project.create con alcance org/equipo, calendario/equipo de la misma org y propietario project_creation en la misma transacción. Código único/org. Listado carga metadatos solo para IDs autorizados; no privilegio implícito de platform.admin. Vista pública omite createdXid y no consulta datos económicos.
- Organización NO KEY UPDATE→actor→proyecto→destinatario bajo bloqueo y snapshot SQL actual. Revisión optimista en toda mutación existente. NO KEY UPDATE permite el KEY SHARE de FK de auditoría mientras Graph bloquea usuario, evitando esa inversión en AP-013. Actor y sustituto se bloquean/revalidan; revocación local y sesiones del destinatario se invalidan en la misma transacción.
- Visibilidad/equipo solo owner y confirmAccessChange=true; manager no amplía audiencia. Archivo con archivedAt deja el proyecto de solo lectura y conserva estado; restaurar conserva ese estado. Registro legado status=archivado exige estado destino explícito.
- Owner asigna manager/member/viewer; manager solo member/viewer. Sin propia membresía, elevación, degradación/retirada de iguales o superiores, ni capabilityOverrides. Transferencia explícita solo owner, origin=ownership_transfer; conserva el rol del actor según prohibición de modificar su propia membresía y modelo de varios owners. No supone transferencia exclusiva/autodegradación. CHECK y triggers existentes no se relajan; último owner permanece protegido.
- Platform.admin en restringido solo incorporado por owner actuante como aprobador. Membresías no conceden financial/audit/export u otras capabilities excepcionales. Retirar membresía no borra grants independientes: acceso se evalúa por todas sus vías vigentes.
- P-27 resuelta por instrucción expresa del usuario en esta sesión: sustituto activo con acceso actual o null explícito para «sin responsable». Omisión con tareas asignadas devuelve422 sin cambios. Tareas, revisión, sesiones, membresía, auditoría por tarea y outbox en la misma transacción. Se preservan fechas, esfuerzo estimado e historial.
- Migración0007 solo amplía la función de catálogo audit con code/archivedAt como metadatos sin valores; sin tablas nuevas, UPDATE/DELETE históricos ni cambios de permisos DB.

## Contrato HTTP implementado

Todas las rutas llevan prefijo /api/v1. Mutaciones de recurso existente exigen expectedRevision.

| Método/ruta | Contrato |
|---|---|
| GET /projects | Solo proyectos accesibles |
| POST /projects | code, name, visibility, startDate, calendarVersionId; teamId/clientLabel/deadline opcionales;201 y owner inicial |
| GET/PATCH /projects/:id | Metadatos autorizados; patch cerrado, status no archivado; confirmación para audiencia |
| POST /projects/:id/archive | expectedRevision; solo lectura mediante archivedAt |
| POST /projects/:id/restore | expectedRevision y status opcional; obligatorio si status legado=archivado |
| GET/PUT /projects/:id/members | Lectura mínima userId/role/displayName; PUT userId,role manager/member/viewer,expectedRevision |
| DELETE /projects/:id/members/:userId | expectedRevision; responsibleReplacement:{userId:UUID o null} obligatorio si hay tareas como responsable |
| POST /projects/:id/ownership | userId distinto y expectedRevision; solo owner, operación explícita |

Cambiar calendarVersionId requiere PLAN_PREVIEW_REQUIRED; cambiar inicio/deadline con tareas también, hasta preview/commit de AP-017/AP-021. No se modifican fechas derivadas por conveniencia. El estado actual y sus permisos se revalidan al guardar.

## Evidencia real

| Comando | Resultado | Exit |
|---|---|---|
| pnpm install --frozen-lockfile | Correcto; lock solo enlace workspace existente |0|
| pnpm lint | ESLint + Prettier correctos |0|
| pnpm typecheck | TypeScript estricto |0|
| pnpm test |407 pasados;102 fixtures futuros del motor omitidos |0|
| pnpm test:security |328 pasados; incluye nueva política y handlers |0|
| pnpm test:integration |274/274 PostgreSQL17.11 real;24 nuevos AP-013 |0|
| pnpm build | Next16.4.6 productivo con todas las rutas |0|
| pnpm test:e2e |5/5 Chromium Next productivo; no bypass de identidad |0|
| pnpm test:auth:e2e |15/15 Chromium con proveedor OIDC/Graph locales + repositorios reales;2 AP-013 positivos/negativos HTTP |0|
| pnpm db:generate |Sin drift; migración0007 custom versionada |0|
| pnpm audit --audit-level=low |0 vulnerabilidades conocidas |0|
| pnpm license:check |418 paquetes/13 licencias |0|
| pnpm sbom --sbom-format cyclonedx --out test-results/ap013-sbom.cdx.json |Generado tras E2E para conservarlo |0|

Pruebas PostgreSQL con bases temporales aleatorias y roles limitados, contenedor sintético previo asserta-ap012-verify puerto55433 preservado. Sin datos reales ni credenciales versionadas. Incluye unicidad409, calendario y referencias ajenas, filtros404, confirmación de audiencia, archivo/restauración, autoasignación/elevación/igualdad negativas, aprobación owner para admin restringido, P-27 nulo/sustituto/omisión inválida, sesiones opacas revocadas, fallo tardío INSERT outbox sin éxito ni mutaciones persistidas y dos barreras observadas de concurrencia/revocación. No se afirma ninguna barrera de futuros grants/SSE/jobs.

Intentos iniciales fallidos: typecheck exit2 por optional Zod frente a exactOptionalPropertyTypes (corregido normalizando propiedades definidas sin cast del payload); integración inicial16/19 por DATE convertido a Date en el driver del test (corregido mediante SELECT date::text, sin UTC); lint exit1 por reasignación de excepción (corregido sin supresión). Un E2E14/15 falló al cerrar trazas ENOENT porque el autor lanzó ambas suites Playwright sobre test-results en paralelo; suites repetidas en serie,5/5 y15/15. Ningún fallo se cuenta como éxito ni se debilitó validación.

## Revisión separada, riesgos y rollback

Revisión separada del autor, **no independiente**. Hallazgos resueltos y verificados: sesiones de destinatarios, carrera de baja del actor con bloqueo real, sustituto activo revalidado, no restaurar a estado inventado y no cambiar calendario sin preview. Seguridad/dominio/regresión y diff revisados; revisión humana de PR pendiente.

Bloqueo de organización deliberadamente conservador: serializa mutadores de la misma org; su rendimiento global se evalúa en AP-052, no se declara un SLO medido aquí. Lecturas usan snapshot repetible y autorización vigente al iniciarse; no se promete cancelar lecturas ya en curso. API de listado sin paginación nueva; UI, búsqueda/filtros visuales y preferencias son AP-015a/b. UI no cambia: capturas no aplican. La transferencia preserva propietarios anteriores por EP-12; no añade excepciones de autodegradación ni retirada de iguales.

No implementa creación/edición general WBS AP-014, preview AP-017/AP-021, grants/equipos con segundo aprobador o break-glass AP-011b, ni todo ST-04/ST-06 de esas superficies. P-15/P-28 y demás decisiones pendientes no se aprueban por este ticket. Sin declaración ENS, tenant ni datos corporativos reales.

Rollback de código preserva datos, auditoría e historial. La función0007 amplía campos seguros y puede conservarse al volver al código anterior; no se proponen down destructivo, borrado de historia o reactivación de sesiones revocadas. Siguiente AP-014 y AP-015a, leyendo sus dependencias y decisiones pendientes antes de implementar.

CI remota de implementación verificada por API: quality, supply-chain (incluido secret scan), database y e2e success en el commit d24ab0f. No implica aprobación humana ni cumplimiento ENS.
