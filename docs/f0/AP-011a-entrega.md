# AP-011a — Autorización centralizada: entrega técnica

2026-12-02. RF-13/RNF-01; ST-01/ST-09 en superficies implementadas; ADR-004/008. Base técnica AP-010 (PR #12 fusionada por humano en d798b82, CI46832330594 success). Rama feat/AP-011a-central-authorization. Sin merge a main ni despliegue por el agente.

## Resultado e invariantes

@asserta/contracts define snapshot/decisiones y catálogo único de capabilities. @asserta/authorization contiene política pura con tiempo explícito, sin reloj global/DB/Node/DOM. Grants org/team/project, directos/equipos aprobados por tercero, vigencia/caducidad/revocación, cadenas delegables sin ciclos ni ampliación de alcance/restringidos. Project.read por roles cerrados; plan.edit solo owner/manager, archivado solo lectura; capabilities financieras/auditoría/export/integración/aprobación requieren grant explícito. Platform.admin nunca implica contenido/finanzas. Desconocidos, duplicados y estados malformados fallan cerrados.

ProjectDecision y guards server-side distinguen 404 inexistente/inaccesible y 403 acción sobre legible. Financial/export solos no revelan proyecto. Proyección pública separada de cargador económico: sin financial.read no se llama ni incorpora este último. Son puertos server-side para lectores/transacciones de recursos; las APIs de proyectos/tareas se entregan en AP-013/AP-014. No se afirma ST de export/job/SSE/historial aún inexistentes.

Administración AP-010 recibe política central compuesta en servidor; no hay booleano/función de permisos procedente de JSON. Conserva bloqueo organization y recuento final de admins. Retirados helper y 13 tests duplicados del evaluador limitado; 64 pruebas centrales cubren su semántica y amplían scopes/cadenas/roles. Invalidclock falla cerrado con Set vacío. A1–A6 no se debilitan.

## Dos P1 hallados y corregidos

Auditor independiente /root/audit detectó que varias SELECT bajo READ COMMITTED podían mezclar membresías antiguas con grants nuevos. Se cambió a UNA sentencia SQL parametrizada con CTE/jsonb; permisos y referencia task→project comparten instantánea. El guard no acepta lector de múltiples SELECT como sustituto. [PostgreSQL17 §13.2](https://www.postgresql.org/docs/17/transaction-iso.html) documenta una instantánea por SELECT y posibles diferencias entre comandos consecutivos.

El mismo auditor detectó microsegundos en timestamps default now(): epoch*1000 podía no ser entero y la política denegaba registros válidos. Cuatro timestamps usan floor(epoch*1000)::bigint, preservando NULL y precisión ms. Regresiones reales .123456, now() y archivedAt verificadas.

Prueba de consistencia: dos estados comprometidos (miembro sin grant / grant sin miembro) deniegan; el híbrido sintético demuestra el fallo original. Reader cuenta un execute por carga y por guard de tarea. **No se ejecutó una carrera con barrera dentro de la consulta**; la garantía de instantánea corresponde a la sentencia única y MVCC documentado. Auditor reinspeccionó ambos P1 corregidos y no encontró nuevos bloqueantes; no afirmó ejecutar suites del coordinador.

## Resultados reales

| Comando | Resultado | Exit |
|---|---|---|
| pnpm lint / pnpm typecheck | Correctos | 0 |
| pnpm test | 247 pasados,102 fixtures futuros omitidos | 0 |
| pnpm test:security | 168 pasados, núcleo+autenticación/admin | 0 |
| pnpm test:integration | 152/152 PostgreSQL17.11 real (12 nuevos AP-011a) | 0 |
| pnpm db:generate | Sin drift, cinco migraciones intactas | 0 |
| pnpm build / pnpm test:e2e | Build productivo,4/4 Chromium | 0 |
| pnpm test:auth:e2e | 13/13 OIDC/Graph locales+PostgreSQL | 0 |
| pnpm audit --audit-level=low | 0 vulnerabilidades | 0 |
| pnpm license:check | 418 paquetes/13 licencias | 0 |
| pnpm install --frozen-lockfile | Correcto | 0 |
| pnpm sbom --sbom-format cyclonedx --out test-results/ap011a-sbom.cdx.json | Generado localmente | 0 |

Primeros intentos typecheck/build fallaron por un import task ausente durante edición (exit2/1); eliminado al sustituir consulta separada por snapshot atómico. No se declara éxito del intento fallido. No cambian versiones externas: lock solo añade enlaces workspace authorization→contracts, database→contracts y web→authorization. No cambios SQL DDL/roles; catálogo DB reexporta contrato idéntico sin drift.

## Riesgos y continuidad

P-13 cartera restringida no ratificado: failclosed para ese agregado, sin modificar project.read. P-28 no aporta edición de colaborador. Break-glass y alta/revocación de concesiones se escriben en AP-011b, no aquí. Investigación independiente /root/ap008 detectó laguna entre tres identidades requeridas por access_grant y dos actores del flujo access_request/ADR: [cuestión](AP-011b-cuestion-break-glass.md), elevada al responsable sin inventar tercer actor ni relajar CHECK.

Revisión separada del autor + auditor independiente real. Rollback de código conserva tablas/auditoría y enlaces internos coherentes; nunca reactivar sesiones/grants revocados. No hay migración, UI nueva ni credenciales reales; capturas no aplican. AP-012 puede avanzar independientemente del flujo break-glass. F1 sigue abierta; ni aprobación corporativa ni cumplimiento ENS simulados.
