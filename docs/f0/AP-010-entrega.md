# AP-010 — Usuarios y equipos: entrega técnica

2026-12-02. RF-02/RF-32; RNF-01/11/12; ST-11 local; ADR-004/008/010. Rama feat/AP-010-user-administration. Base de PR: reparación AP-007 PR #11, necesaria por errores de merge en main b0750fb. Sin merge a main ni despliegue por el agente.

## Resultado

API /api/v1/admin/users y teams: alta/actualización por tid+oid con tenant derivado del servidor, UPN no duplica identidad ni reactiva perfiles deshabilitados, baja/reactivación local, revocación masiva, equipos y pertenencias sin autoasignación. Actor de sesión validada/Graph, Origin/CSRF, esquemas estrictos sin actorId/tid/approvedBy/isAdmin, cuerpo hasta 4096 bytes incluso chunked, respuestas no-store y errores sanitizados.

platform.admin org se revalida dentro de la transacción con bloqueo organization. No concede project.read ni financial.read. Evaluador acotado respeta usuarios activos, grants org exactos, directos/equipo, aprobación de tercero, caducidad/revocación y cadenas delegables sin ciclos. AP-011a lo consolidará en el evaluador general.

Dos bajas locales concurrentes no eliminan al último administrador efectivo. La baja del último owner activo devuelve LAST_OWNER sin exponer proyecto; exige transferencia AP-013. Bloqueo de proyectos por orden; futuros grants/membresías deben compartir orden organization → project/team. ALLOW/outbox y mutación/revocación atómicos; DENY/ERROR tras rollback, sin datos de perfil ni SQL en diff. Conflicto de nombre de equipo conocido devuelve TEAM_NAME_CONFLICT/409, no 503.

Altas en equipos con grants se deniegan hasta el flujo de segundo aprobador de AP-011b/AP-013. ST-05 y ST-04/06 completos NO se dan por superados. La retirada de pertenencia pierde inmediatamente la autoridad derivada en el evaluador, sin confiar en permisos almacenados en cookie. Cascade de concesiones general corresponde a AP-011b. Seed sintético incluye admin local explícito; no bootstrap HTTP ni bandera de privilegios. Primer administrador real requiere procedimiento IT no ejecutado.

## Evidencia

- pnpm install --frozen-lockfile: exit 0, dependencias/lock sin cambios.
- pnpm lint / pnpm typecheck: exit 0; pnpm test:security: 117/117, exit 0.
- pnpm test combinado con reparación #11: 196 pasados, 102 fixtures futuros omitidos, exit 0.
- pnpm test:integration: 140/140 PostgreSQL 17.11 real, exit 0 (125 regresiones +15 AP-010).
- pnpm build y pnpm test:e2e: exit 0 tras arreglo de configuración Zod; 4/4 Chromium contra Next de producción. Regresión OIDC/Graph Chromium 13/13 de la sesión anterior; no se presenta como E2E administrativo positivo completo.
- Casos nuevos: identidad estable/UPN, no reactivación, autoridad/DENY, baja/revocación, último admin directo/equipo, dos bajas concurrentes, rollback auditoría, expiración/org ajeno, equipo/autoinclusión/grants, último owner negativo y dos owners positivo/concurrente, nombre duplicado y retirada de autoridad derivada.

Intentos fallidos preservados: tipo inferido UUID/perfil incompleto de mock (typecheck exit 2), formato (lint exit 1), configuración inválida capturada como entrada 400 (E2E exit 1, 3/4). Corregidos sin casts ni debilitar A1–A6: error de configuración 503, error de JSON de cliente 400. La prueba distingue AUTHENTICATION_UNAVAILABLE y ADMINISTRATION_UNAVAILABLE.

## Auditoría independiente y límites

/root/audit, solo lectura, revisión independiente real: sin P0/P1 confirmados. P2 de nombre de equipo corregido y verificado por inspección; brechas de evidencia de owners positivo/concurrente y retirada derivada cubiertas con tests del coordinador. El auditor no afirmó ejecutar suites; checks Node de reparación y diff --check exit 0 sí ejecutados.

ST-11 protege operaciones administrativas locales. Bajas corporativas de Graph y expiraciones externas pueden dejar cero administradores y deben obedecerse; no se promete impedirlas. Sin tenant/credenciales reales ni aprobación IT/Seguridad (P-09/32/33/37 pendientes). UI C administrativa queda para el shell/vistas correspondientes; sin cambio UX, capturas no aplican.

Sin migraciones nuevas. Rollback de código conserva usuarios, auditoría y sesiones revocadas; nunca deshacer revocaciones ni retirar grants reales por automatismo. Sin dependencias nuevas; supply-chain se verifica en CI. Siguiente AP-011a, luego AP-011b/AP-012/AP-013; F1 sigue abierta.

Reparación dependiente PR #11: CI 46831327151 (77532a7) quality/database/supply-chain/e2e todos success. Las versiones/lockfile siguen idénticos; no se repite una afirmación antigua de CI main verde (b0750fb fallaba).
