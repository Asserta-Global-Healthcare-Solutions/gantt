# AP-010 — Plan de ejecución

2026-12-01. RF-02/RF-32, RNF-01/11/12, ST-11; ADR-004/008/010; modelo v1.1. Base técnica AP-009 PR #8, rama feat/AP-010-user-administration. Sin UI nueva: shell administrativo C corresponde a AP-015a.

## Objetivo y límites

Servicio transaccional de usuarios/equipos: alta y actualización por tid+oid (tenant derivado de organization), baja/reactivación local explícita, revocación masiva, creación/renombrado de equipos y pertenencias sin grants; las pertenencias que amplían privilegios se deniegan hasta AP-011b/AP-013. Exponer mediante /api/v1 con sesión/Graph, Origin y CSRF. Sin autoasignación, secretos corporativos, Graph de escritura, gestión de grants ni permisos de contenido. AP-011a ampliará el evaluador central al resto de capabilities; AP-010 solo necesita platform.admin org y no lo equipara a project.read.

## Archivos e invariantes

packages/database/src/queries/administration*: autorización org y mutaciones en la misma transacción; bloqueo organization FOR UPDATE serializa cambios y recuento del último administrador efectivo (directo o equipo). Revalidar actor activo y grants vigentes tras el bloqueo. Toda baja/cambio de permisos revoca sesiones, auditoría y outbox atómicos. Registrar DENY por separado tras rollback; sin duplicar datos privados en diff.

Usuarios: identidad inmutable, UPN no identifica, no borrado físico. Equipos: actor no se añade a sí mismo ni elimina su propia pertenencia; sin grants el alta puede aprobarse directamente por servicio, con grants se deniega el alta (TEAM_HAS_GRANTS) hasta implementar el evaluador general y segundo aprobador en AP-011b/AP-013, que son los tickets normativos de ese flujo. No aceptar approvedBy desde JSON como aprobación. Cambios del último admin bloqueados incluso en concurrencia.

Riesgos: carrera último admin, grants a equipo expirados/revocados/derivados, escalada por pertenencia, aprobación falsificada y errores auditados. Alternativa rechazada: admin boolean en user o confianza en roles UI. Evaluador limitado y explícito de platform.admin org mediante snapshot dentro de transacción; no inventar capabilityOverrides.

## Pruebas y revisión

Propiedades positivas/negativas del evaluador con reloj inyectable. PostgreSQL 17 real: alta repetida/cambio UPN, tenant ajeno, usuario sin permiso, baja inmediata, revocación, último admin directo/equipo y dos bajas concurrentes; rollback si falla auditoría; pending/aprobación por tercero y prohibición de autoasignación. Handlers validan esquema estricto/sesión/Graph/CSRF. Lint/typecheck/unit/integration/build y rutas HTTP según superficie implementada; no declarar casos no ejecutados. Diff y seguridad en revisión separada, no independiente (sin créditos de subagentes).

Plan revisado contra backlog y límites: ejecución ordinaria autorizada; no merge ni despliegue. P-09/32/33/37 siguen bloqueando tenant real, no estas pruebas sintéticas. AP-011a deberá usar el mismo bloqueo de organization al cambiar grants platform.admin para mantener ST-11.

Revisión crítica tras leer precedencias: el flujo de segundo aprobador corresponde explícitamente a AP-011b y pruebas de team_member también a AP-013. AP-010 no adelanta ni simula ese aprobador: mantiene denegación cerrada en equipos con grants. El seed sintético añade un grant local platform.admin explícito; no existe bootstrap por HTTP ni bandera de privilegios. El alta real del primer administrador requiere procedimiento de IT fuera del runtime y nunca se ejecuta aquí.

Recuperación 2026-12-02: bloqueo de créditos anterior superado. Arreglo 400/503 aplicado y probado. Auditor /root/audit independiente disponible: P2 nombre de equipo corregido a409 y regresiones owners/cadena derivada añadidas. ST-11 solo operaciones locales; Graph/caducidad externa puede dejar cero admins. Base de publicación PR #11 para preservar main reparada; sin merge a main por el agente.
