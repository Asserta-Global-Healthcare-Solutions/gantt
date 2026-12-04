# AP-017.1 — Base API de calendarios inmutables

[PR #20 abierta](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/20), implementación f092259. Revisión humana pendiente; sin seguimiento ni espera de CI por instrucción expresa del usuario. Push normal de rama verificado; sin merge ni despliegue.

2026-12-04. RF-09/13/14/32; RNF-01/02/06/10/11. Base origin/main065666e (PR19 integrada externamente), rama feat/AP-017-calendar-versions, worktree C:/repositorios/gantt/wt/ap017. [Plan revisado](AP-017-plan.md), autorización permanente técnica. Sin merge ni despliegue. AP-017 **En curso**: esta entrega habilita la base administrativa para AP-021; faltan editor visual C · Asserta y aplicación de versión al proyecto con preview/commit. P-04 continúa pendiente; solo datos sintéticos.

## Contrato y cambio mínimo

| Ruta bajo /api/v1/admin/calendars | Operación |
|---|---|
| GET / | Calendarios de la organización del actor |
| POST / | Crear calendario y primera versión atómicamente |
| GET /:calendarId | Metadatos y versiones descendentes |
| POST /:calendarId/versions | Publicar instantánea completa con expectedVersion |
| GET /:calendarId/versions/:versionId | Instantánea y excepciones ordenadas por fecha |

POST creación exige `name`, `timezone`, `weekdayMinutes` (lunes a domingo) y `exceptions`; publicación exige los mismos datos de instantánea y `expectedVersion`, sin name. Excepción: `{date, availableMinutes, reasonCode}`. Zod strict en todos los niveles; siete enteros0..1440, al menos un día semanal laboral, fechas civiles reales/únicas, zona IANA admitida por ICU, códigos técnicos `[A-Z][A-Z0-9_]{0,31}`, hasta10000 excepciones y1MiB de cuerpo leído en streaming. No hay campo de descripción/motivo libre ni validFrom; no se define calendario corporativo ni catálogo RRHH. Cada publicación reemplaza la instantánea completa; una lista vacía elimina excepciones solo de la versión nueva.

Respuestas de escritura201 con `{calendarId,id,version}`. Lecturas200, entrada inválida400, sesión inválida401, CSRF/permiso403, calendario/versión ajenos o inexistentes404, nombre duplicado/expectedVersion obsoleta409, infraestructura/configuración inválida503. Cache-Control no-store y correlación en todas las respuestas del handler. No hay UPDATE/DELETE ni selección automática de versión para proyectos.

Archivos: contratos tipados, entrada pública DB/calendars, servicio DB con política/validador inyectados desde web (A3), composición/validación/handlers web y cuatro rutas Next; tests de esquema/HTTP/PostgreSQL/producción. Script de seguridad incluye calendarios. Sin dependencias nuevas, lockfile, migraciones, cambios de motor, UI o permisos nuevos.

## Invariantes y revisión separada

Sesión opaca y comprobación Graph antes de operar, CSRF en POST. Servicio revalida platform.admin org bajo bloqueo de organización y del actor: coordina administración local y baja Graph sin inferir acceso a proyectos. IDs/actor/fecha/versión/XID internos no se aceptan del cliente. Consultas limitadas a organización; versión siempre vinculada al calendario consultado. El bloqueo serializa asignación de versión; expectedVersion evita publicación concurrente silenciosa. No es el mecanismo idempotente de plan AP-021.

Inserción de calendario/versiones/excepciones y evidencia ALLOW/outbox en la misma transacción; fallo tardío revierte todo. Evidencia con IDs, actor servidor y acción segura; no copia nombres, zonas ni excepciones en logs/diff. Lecturas no producen outbox de éxito. Fallos generan DENY/ERROR aparte, sin mensajes de excepción. Se conservan triggers AP-008: versiones/excepciones inmutables y excepciones solo en la transacción creadora. La publicación no toca project.calendarVersionId ni revisión; el bloqueo PLAN_PREVIEW_REQUIRED de AP-013 continúa.

Revisión separada del autor, **no independiente**: contraste de RF/ADR, matriz de dependencias, aislamiento org/calendario, privilegios, CSRF, estados HTTP, invariantes transaccionales y carreras. Hallazgo corregido y verificado: bloqueo del actor frente a baja Graph; prueba observa pg_blocking_pids antes de desactivar y liberar. Hallazgo E2E corregido: Zod de configuración del servidor no debe producir400 de cliente; ahora503, con regresión. No se afirma auditoría independiente ni aprobación humana.

## Verificación y fallos reales

- Baseline `pnpm install --frozen-lockfile` y `pnpm test`: exit0,701 pasadas/45 fixtures futuros omitidos.
- Primera integración focalizada:9 pasadas/1 fallo, exit1; fixture intentaba insertar organization.name inexistente. Corregido a timezone; regresión completa `pnpm test:integration`:302/302, exit0, PostgreSQL17 real con roles limitados y bases temporales sintéticas. Después del caso adicional de baja Graph: `pnpm test:integration tests/integration/calendars.test.ts`,11/11,exit0 (no se presenta como303 ejecutadas juntas).
- Casos nuevos: creación completa/actor/evidencia, publicación conservando versión anterior y proyectos, permisos de todas las operaciones, actor/grant desactivado/caducado/revocado, aislamiento org y versión ajena,400 sin escritura,409, dos publicaciones concurrentes, triggers inmutables, espera real de baja Graph y rollback de outbox. Unitarias de esquema/HTTP43 pasadas,exit0.
- `pnpm db:generate`:exit0, sin drift ni migraciones. `pnpm build` inicial:exit0, todas las rutas incorporadas.
- Primer typecheck detectó mock getVersion incompleto; corregido. Lint inicial detectó dos variables de test sin usar y, después, formato package.json; corregidos. Typecheck posterior detectó tupla del E2E sin as const; corregida. No se relajaron reglas.
- E2E base inicial5/5,exit0; al añadir caso de calendarios5 pasadas/1 fallida,exit1 por clasificación400/503 de configuración. Corregido en handler y regresión unitaria. Resultados finales del build/E2E/lint/typecheck/regresión se registran antes de publicar.

Entorno .env ignorado reutiliza PostgreSQL sintético existente puerto55433. No se imprimieron ni versionaron credenciales; contenedores/volúmenes/checkouts anteriores preservados. Sin cambios UX; capturas no aplican. No se ejecutan benchmarks ni isomorfía porque no cambia el motor. Sin SCA/licencias nuevas por no añadir paquetes. Por instrucción expresa no esperar ni seguir CI.

Verificación final tras correcciones: `pnpm test`744 pasadas/45 fixtures futuros omitidos, `pnpm test:security`478/478, ambos exit0; `pnpm lint`, `pnpm typecheck`, `pnpm build` y `pnpm install --frozen-lockfile` finales exit0. `pnpm test:e2e`6/6 Chromium sobre Next de producción,exit0, incluyendo las cinco operaciones nuevas con identidad falsificada y configuración inválida. Integración final completa302/302 más repetición focalizada11/11 descrita arriba. No se atribuye E2E administrativo positivo al test sin configuración; el flujo positivo con DB real se verifica en integración, el handler autenticado en unitarias. Documentación/trazabilidad/backlog actualizados; diff sin errores de whitespace.

## Límites, rollback y continuidad

Sin migración de datos: rollback de código/rutas/exports y composición, sin borrar instantáneas publicadas ni historial. No se modifica ningún calendario real ni el tenant. Listados administrativos sin paginación, como usuarios/equipos existentes; una organización con catálogo muy grande requerirá paginación futura. Bloqueo org prioriza coherencia administrativa frente a concurrencia de publicaciones. El editor C · Asserta y el cambio de calendario con impacto siguen pendientes AP-017/AP-021; no se declara cerrado AP-017 ni RF-09 completo. P-04/P-15/P-34/P-35 y gates corporativos conservados. Siguiente AP-021 para persistencia y cierre AP-014; ningún merge a main ni despliegue autorizado.
