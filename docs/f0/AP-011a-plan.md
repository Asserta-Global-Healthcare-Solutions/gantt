# AP-011a — Autorización centralizada: plan técnico

2026-12-02. RF-13/RNF-01, ST-01/ST-09, ADR-004/008 y matriz 05 §2. Base AP-010 PR #12 (sobre reparación #11); rama feat/AP-011a-central-authorization. Ejecución ordinaria autorizada; sin merge ni despliegue. Fuentes leídas: README, AGENTS, backlog, requisitos y modelo/ADR. No reiniciar F0.

## Objetivo y límites

Implementar evaluador deny-by-default en paquete normativo @asserta/authorization, contratos de snapshot/decisión en @asserta/contracts, carga PostgreSQL con alcance organizativo y composición server-side. Ningún import database→authorization (A3). Sustituir en composición el evaluador acotado platform.admin de AP-010 por el central; autorización y escritura administrativa siguen bajo organization lock. Sin capacidad adicional por rol ni capabilityOverrides.

Scope org/team/project, directos y equipos con membresía aprobada; vigencia/revocación/derivación delegable acíclica, restricción includesRestricted o scope project. platform.admin no concede contenido/finanzas. Roles de proyecto: lectura para owner/manager/member/viewer y gestión de miembros solo owner/manager; financial.*, audit.read, export, integration.manage y time.approve requieren grants explícitos. Las reglas de asignar/degradar roles y break-glass se escriben en AP-011b/AP-013; no crear concesiones aquí.

404 para proyecto inexistente/inaccesible, 403 para acción denegada sobre legible, archivado solo lectura; payloads económicos solo con financial.read y escritura con financial.write, sin que estos grants impliquen project.read. Snapshot cargado del servidor, sin confiar en DTO de cliente. La consulta de recursos futuros (export/job/SSE) reutilizará el guard al existir esos tickets; no afirmar ST de superficies aún ausentes.

P-13 cartera restringida y P-28 edición de colaborador siguen pendientes: no decidirlos por conveniencia ni añadir permisos de edición de hechos. No modificar engine, UI, tenant ni políticas corporativas.

## Archivos, riesgos y pruebas

contracts/src/authorization.ts, authorization/src/policy.ts y tests; database consultas de snapshot y adaptadores web. Riesgos: herencia de scopes/cadenas, cross-org, equipos sin aprobación, duplicación de reglas, IDOR y leaks económicos. Políticas puras con now inyectado y timestamps numéricos; nada de process/clock global en evaluador. Consultas parametrizadas y reutilizables dentro de transacción; no snapshots de cliente.

Positivos/negativos por rol/capability/scope, expiración exacta, cross-org, restringidos, ciclos/padre revocado/pérdida del concedente, 404/403/archivado y campos económicos. Integración PostgreSQL real para snapshots y revocación local inmediata, regresión AP-010 último admin. Lint/typecheck/unit/security/integration/build/HTTP según superficie presente. Auditor independiente revisa diff y evidencia; no cierre F1 ni ST futuras simulado. Dependencias solo internas workspace, sin cambiar versiones externas.

Plan revisado críticamente: separación contratos/evaluador/DB preserva A3; el puerto de política de administración se compone en servidor y nunca desde entrada HTTP. Implementar y probar antes de abrir PR propia, apilada sobre #12 si sigue abierta.
