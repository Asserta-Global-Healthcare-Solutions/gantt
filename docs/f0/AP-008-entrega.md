# AP-008 · PostgreSQL 17, Drizzle y migraciones

Fecha: 2026-12-01. Estado: implementación y validación local entregadas; revisión humana y CI remota pendientes. No se cierra F1 ni se declara listo el producto v1.
Fecha: 2026-12-01. Estado: implementación validada localmente y en CI de integración; revisión humana pendiente. No se cierra F1 ni se declara listo el producto v1.

Actualización: CI de integración [46639386624](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/46639386624) en `8ae1039`, `quality`, `database`, `supply-chain` y `e2e` en success. La revisión humana continúa pendiente.

## Requisitos y plan ejecutado

`RF-03`, `RF-04`, base de `RF-13`/`RF-14`/`RF-34`, `RNF-10`/`RNF-11`/`RNF-12`, `ST-04`/`ST-06`/`ST-13`, `ADR-001`/`ADR-004`/`ADR-008`/`ADR-009`. Se continúa el plan aprobado de [AP-006 §2](AP-006-plan-f1-ap007-ap008.md), conservando el trabajo recuperable del worktree y corrigiendo los hallazgos antes de integrarlo.

Se incorporan 22 tablas del catálogo inicial, SQL explícito y snapshots Drizzle: `0000_init` (esquema), `0001_constraints_and_roles` (triggers/privilegios), `0002_preferences_catalog` (catálogo cerrado de columnas). Sin tablas económicas de F4/F5 ni `economic_history`, que corresponde a AP-012. No se introduce API ni autorización de servicio de tickets futuros.

## Invariantes y correcciones

- Bootstrap local como `postgres`; `asserta_migrator` sin superusuario, CREATEDB, CREATEROLE ni BYPASSRLS. `asserta_app` carece de DDL/TRUNCATE/escalada de rol; `audit_event` solo SELECT/INSERT. `asserta_purge` es NOLOGIN e inactivo en runtime. Cada tabla recibe permisos explícitos; no hereda CRUD por defecto.
- Identidad `(tid, oid)`, sesión por hash, FKs compuestas de tareas/vínculos/colaboradores/conflictos, enums cerrados y checks del contrato 1.1.1. Sin `owner_id`, `capability_overrides` ni tipos SQL monetarios inexactos.
- `project.created_xid` y `calendar_version.created_xid` se fuerzan al INSERT: el DEFAULT heredado permitía falsearlos. Metadatos de membresía se fijan desde `app.actor_id`; creación inicial solo para creador/owner dentro de la transacción original; se rechaza la autoactualización incluso falseando las columnas de actor.
- El trigger de grants valida cualquier UPDATE, incluida la reactivación de un grant revocado. No permite concedente/aprobador dentro del equipo destinatario. Los dominios inválidos se rechazan por CHECK antes de intentar resolver referencias polimórficas.
- Calendario y excepciones inmutables; excepciones insertables únicamente en la transacción de su versión. Preferencias con schemaVersion 1, límites y catálogo cerrado; unicidad de vista global con projectId NULL y consultas siempre parametrizadas por userId.
- Seeds sintéticos PPV2/MERP/ILAB/AUDA: 10 usuarios, 4 proyectos y 11 tareas, UUID deterministas y dominio `example.invalid`. La segunda ejecución crea 0 proyectos.

## Evidencia local real

La suite crea bases aleatorias dentro de PostgreSQL **17.11** real en Docker, comprueba la versión mayor y elimina únicamente sus bases temporales. Se utilizó `asserta-ap008-verify` en `127.0.0.1:55432`; se preservó el contenedor previo en 5432 y sus volúmenes. Credenciales aleatorias locales, nunca versionadas ni impresas.

| Comando | Resultado |
|---|---|
| `pnpm test:integration` | 108/108, exit 0; repetido en el árbol combinado |
| `pnpm typecheck` | exit 0, tras corregir el tipado del harness sin añadir pg a la raíz |
| `pnpm lint` | exit 0 |
| `pnpm test` en rama AP-008 | 29/29, exit 0 (incluye A6 y sus negativos) |
| `pnpm db:generate` | exit 0; 22 tablas, sin diferencias de esquema; repetido tras override esbuild |
| `pnpm db:migrate` | exit 0 desde CLI real |
| `pnpm db:seed` dos veces | exit 0 ambas; projectsCreated 4 y luego 0 |

La integración cubre migración vacía, N-1→N con datos sintéticos, reejecución idempotente, roles, rollback de plan/auditoría/outbox, outcomes ALLOW/DENY/ERROR, autoasignación y autoaprobación, membresías, creación fuera de transacción, reactivación de grants, FKs compuestas, unicidad de vínculos/identidad/código/preferencias, rangos, enums y catálogo de columnas. No equivale a ejecutar las ST de autorización de API futuras. Los primeros intentos fallaron por falta de variables del harness y expectativas/operación SQL de prueba; se corrigieron y repitieron, sin desactivar constraints ni conceder UPDATE sobre colaboradores para hacer pasar el test.

La CI añade un job `database`: genera credenciales efímeras, levanta la imagen fijada por digest con Compose, ejecuta migrate, seed dos veces e integración y apaga el servicio. Las pruebas sin conexiones configuradas fallan explícitamente.

## Dependencias y revisión

Registro npm oficial verificado el 2026-12-01: [drizzle-orm 0.45.4](https://registry.npmjs.org/drizzle-orm/0.45.4) Apache-2.0 (2026-10-08), [drizzle-kit 0.31.11](https://registry.npmjs.org/drizzle-kit/0.31.11) MIT (2026-09-21), [pg 8.23.1](https://registry.npmjs.org/pg/8.23.1) MIT (2026-09-30), [@types/pg 8.23.1](https://registry.npmjs.org/@types%2fpg/8.23.1) MIT (2026-08-17). Cumplen 14 días. Scripts de instalación esbuild denegados; generación real verificada sin postinstall.

Audit detectó `esbuild 0.18.20` mediante `@esbuild-kit/core-utils`. Override limitado a `@esbuild-kit/core-utils>esbuild = 0.25.12` (MIT, publicación 2025-11-01, ya usado directamente por drizzle-kit); [aviso GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99). Tras el override, `pnpm audit --audit-level=low`: **0 vulnerabilidades, exit 0** y `db:generate`: exit 0. También se conserva el parche cross-spawn documentado en [AP-007 seguimiento](AP-007-seguimiento-2026-12-01.md).

Auditor independiente real revisó SQL, roles y tests y encontró los bypasses de xid y reactivación; confirmó las correcciones por inspección y señaló negativos adicionales. El coordinador completó esos tests y verificó los 108 casos reales. La revisión final del coordinador es una revisión separada, **no independiente**; el auditor no emitió aprobación final tras agotarse los créditos de los subagentes.

## Operación, límites y rollback

Copiar `.env.example` a `.env` y definir contraseñas aleatorias locales y URLs de migrator/app/admin de pruebas; `pnpm db:up`, `db:migrate`, `db:seed`, `test:integration`. El admin solo crea bases temporales del harness; la app usa su propia cuenta limitada. `init-roles.sql` se ejecuta al inicializar un volumen nuevo: no convierte automáticamente roles privilegiados de volúmenes anteriores. No eliminar volúmenes con datos para recrearlos.

Migraciones expand-only. Ante fallo, detener el consumidor y corregir hacia delante; sin DROP/RENAME ni rollback destructivo de datos. No hay despliegue. Concurrencia del último owner y reglas de autorización/delegación se completan en AP-011b/AP-013; aislamiento autorizado de preferencias en API, en AP-015b. No se afirma que esas funcionalidades estén implementadas por disponer ya de tablas/consultas.
