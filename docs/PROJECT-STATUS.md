# Estado del proyecto — punto de recuperación

Actualizado: 2026-12-01. Fuente de recuperación; comprobar siempre Git antes de continuar.

## Estado real y siguiente trabajo

- F0 cerrada técnicamente, F1 en curso. Sin despliegue ni certificación ENS.
- El responsable humano `BilalGates` fusionó [PR #6](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/6) (AP-008/AP-016) y [PR #7](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/7) (sesiones AP-009.1). `origin/main`: `eabb756`; CI [46647680057](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/46647680057) success. El agente no ejecutó esos merges.
- Continuación AP-009.2/.3 en `feat/AP-009-oidc-sessions`, worktree `C:/repositorios/gantt/wt/ap009`: OIDC/Graph, rutas `/api/v1`, simuladores aislados y pruebas completas sintéticas. [Entrega y revisión](f0/AP-009-entrega.md), [plan](f0/AP-009-plan.md). [PR #8 abierta](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/8) hacia main; la #7 ya está cerrada. CI de #8 pendiente de resultado.
- El checkout raíz fue cambiado externamente a main: conservarlo limpio. Escribir código solo en el worktree del ticket. `integration/f1` conserva las bases verificadas; no hacer merges amplios de ramas ya incorporadas por el humano.
- Siguiente: AP-010 (RF-02/RF-32, ST-11), después AP-011a/b, AP-012, AP-013, AP-014, AP-015a/b. Leer requisitos/modelo/ADR antes de cada ticket, plan crítico sin espera de aprobación ordinaria.

## Última evidencia local AP-009

- `pnpm lint`, `pnpm typecheck`, `pnpm test`: exit 0; **160 pasados, 102 omitidos** (fixtures de motor todavía no implementado; no son autenticación omitida).
- `pnpm test:security`: exit 0, **88 pruebas de autenticación**; todavía no representa toda ST-01..23 de fases futuras.
- `pnpm test:integration`: exit 0, **125/125**, PostgreSQL **17.11** real, roles limitados y bases temporales sintéticas.
- `pnpm test:auth:e2e`: exit 0, **13/13 Chromium**, proveedor OIDC RSA/PKCE y Graph HTTP locales, repositorios reales y reloj inyectable. Incluye replay/fijación, revocación y políticas explícitas de caída Graph.
- `pnpm build` y `pnpm test:e2e`: exit 0; cuatro pruebas sobre Next de producción, sin ruta de simulador ni identidad por cabecera/query. El primer build falló por importar migradores desde el barrel DB; corregido con entrada pública `@asserta/database/auth`.
- `pnpm audit --audit-level=low`: exit 0, 0 vulnerabilidades; `pnpm license:check`: exit 0, 418 paquetes/13 licencias; SBOM CycloneDX generado con `--out` (primer intento `--output`, exit 1, corregido).
- `pnpm install --frozen-lockfile` y `pnpm db:generate`: exit 0, sin drift. Gitleaks sobre historial: 61 commits, 0 secretos, exit 0. El escaneo de directorio detectó ocho claves efímeras solo en .next ignorado; no se relajó allowlist.
- Revisión separada del coordinador, **no independiente**: subagentes anteriores agotaron créditos del workspace. Carrera de sesión creada después del corte Graph corregida con marca monotónica persistida y bloqueo del usuario; regresión PostgreSQL positiva/negativa. No simular aprobación humana o corporativa.

## Bloqueos externos

| Decisión | Responsable | Impacto |
|---|---|---|
| `P-01`/`P-02` sponsor y responsable funcional | Dirección | Cierre formal de `AP-001`, go/no-go `AP-035` |
| `P-09`, `P-32`, `P-33`, `P-37` (Entra/Graph/sesiones) | IT + Seguridad | `AP-009` con tenant real (se avanza con simulador aislado) |
| `P-15` break-glass | Seguridad | `AP-011b` (parámetros) |
| `P-08` proveedor de hosting, `P-07`/`P-36` RPO/RTO | IT + Seguridad | `AP-058`, `AP-053`, despliegue |
| `P-21`/`P-22` Jira y Teams reales | IT, propietarios | Verificación real de `AP-046..049` (se avanza con mocks) |
| `P-10`/`P-11`/`P-12` política económica | Finanzas | Validación final de `AP-037`, `AP-040` (datos sintéticos) |
| Ratificación ENS/DPD (`P-05`, `P-06`, `P-35`) | Seguridad, DPD | Cierre de controles y piloto real |
| Protección de rama en `main` | IT/propietario del repo | Mitigación `P2-7` |
| Revisión visual `AP-002b`, Safari/Firefox, NVDA/VoiceOver | Responsable técnico / IT | Antes de `AP-015a`, `AP-022`, `AP-052` |

## Decisiones ratificadas (mandato 2026-11-30)
`@asserta/*`; PostgreSQL 17; cookie `__Host-asserta_sid`; enum `ALLOW/DENY/ERROR`; ESLint 9 temporal; Chromium en CI; TypeScript 5.9.3; renderizador propio; C · Asserta; aritmética decimal exacta; contrato del motor 1.1.1; sin `capabilityOverrides`.

## Pruebas ejecutadas (última verificación)
- `poc/engine-oracle`: `npm test` → 117/117 (90 casos 1.1.0 + 15 casos 1.1.1 + 12 propiedades).
- `integration/f1` (AP-007): `pnpm lint`, `typecheck`, `test` (17), `build`, `test:e2e` (2, Chromium), `license:check` (347 paquetes), `pnpm audit` (0), SBOM CycloneDX: todos exit 0. **No verificado:** CI en GitHub; PostgreSQL en Docker (daemon no activo; solo `docker compose config`).
- Conjunto de dependencias de `AP-007` en directorio temporal: `pnpm audit` 0 vulnerabilidades, `pnpm peers check` limpio.
- Enlaces markdown relativos: 0 rotos.

## Próximas tareas
1. `AP-008` (esquema/BD, `packages/database`) y `AP-016` (motor, `packages/scheduling-engine`) en *worktrees* separados.
2. Después: `AP-009` (con simulador OIDC/Graph), `AP-010`, `AP-011a/b`, `AP-012`, `AP-013`, `AP-014`, `AP-015a`.
3. Comprobar la CI de GitHub tras el primer push de ramas de trabajo.

## Recuperación
`git fetch`; `git checkout integration/f0`; leer este archivo, `AGENTS.md`, `docs/06-BACKLOG.md`, el registro de auditoría y el plan de `AP-007`; ejecutar `npm test` en `poc/engine-oracle`.

## Entrega de esta rama (2026-12-01)

AP-016: entregado tecnicamente, en revision humana y CI remota pendiente. 60 pasados,102 omitidos; Chromium1/1; microbenchmark50 muestras; lint/typecheck: exit 0. Informe: [entrega](f0/AP-016-entrega.md); [cuerpo de PR](f0/AP-016-PR.md). No se cierra la fase ni se fusiona main. Punto central actualizado en integration/f1; esta rama mantiene alcance individual.
AP-008: entregado tecnicamente, en revision humana y CI remota pendiente. 108/108 integracion PostgreSQL 17.11, 29 unitarias/A6; lint/typecheck/generate/migrate/seed: exit 0. Informe: [entrega](f0/AP-008-entrega.md); [cuerpo de PR](f0/AP-008-PR.md). No se cierra la fase ni se fusiona main. Punto central actualizado en integration/f1; esta rama mantiene alcance individual.

Nota de integridad Git: el commit documental 0dfe839 omitio el trailer de coautoria solicitado. Se registra esta correccion en un commit posterior, sin enmendar ni reescribir historial.
| P-09/P-32/P-33/P-37 | IT + Seguridad | Tenant/assignment required, consentimiento User.Read.All y políticas de sesión/caída sin ratificar; AP-009 solo verificado con simuladores. Producción exige configuración explícita, sin valores permisivos por defecto. |
| P-01/P-02 | Dirección | Cierre formal AP-001 y go/no-go AP-035 |
| P-15 | Seguridad | Parámetros de break-glass AP-011b |
| P-08/P-07/P-36 | IT + Seguridad | Hosting y RPO/RTO, AP-058/AP-053 |
| P-21/P-22 | IT y propietarios | Jira/Teams reales; continuar con mocks |
| P-10/P-11/P-12 | Finanzas | Políticas económicas; solo datos sintéticos |
| P-05/P-06/P-35 | Seguridad/DPD | Controles y piloto real; sin declaración ENS |
| Protección de main | Propietario del repo | P2-7 pendiente de verificación |
| AP-002b/P-30/P-31 | Responsable técnico/IT | Cierre visual, Safari/Firefox y lectores antes de AP-015a/AP-022/AP-052 |

## Recuperación y límites

1. Leer este archivo, AGENTS.md, README, backlog y fuentes del ticket. `git fetch origin`, `git status`, `git log --oneline -5 origin/main`, `git worktree list`.
2. No borrar worktrees/ramas con trabajo ni volúmenes previos. AP-008/AP-016 originales se conservan. Docker adicional `asserta-ap008-verify`, puerto 55432; original en 5432 preservado. Pruebas crean y eliminan únicamente su base temporal aleatoria.
3. Sandbox: escrituras en worktrees externos, almacén pnpm y pipe Docker necesitan ejecución técnica escalada. No cuentan como pruebas pasadas los intentos denegados.
4. Sin force-push, reescritura, merge a main por el agente, despliegue, tenants/credenciales reales, datos clínicos ni firmas simuladas. Firma SSH local indisponible: override de firma por comando, sin cambiar configuración. Commits con trailer solicitado.
5. PR por API GitHub usando el credential helper estándar con secreto solo en memoria de proceso, nunca mostrado ni guardado. No hay GH_TOKEN ni gh. PR #6/#7 creadas así y fusionadas por el humano; no repetir la afirmación histórica de que era imposible abrirlas.
6. Revisión automática rechazó un merge amplio de integration/f1 en AP-009 por introducir cambios ajenos al ticket. No se ejecutó. Después de abrir PR #8, GitHub confirmó conflictos únicamente documentales con origin/main (nueve archivos, sin código); se autorizó y realizó merge normal de la base oficial, conservando ambas evidencias. No hubo merge a main por el agente.

## Evidencia histórica y hallazgos

- [AP-008](f0/AP-008-entrega.md): 108 pruebas PostgreSQL iniciales. [AP-016](f0/AP-016-entrega.md): calendario, Node/Chromium, 50 muestras/20 calentamiento; cobertura ramas 95,45 %. Benchmark motor completo reservado a AP-019.
- [Seguimiento AP-007](f0/AP-007-seguimiento-2026-12-01.md): CI 9f9a76f completa verde, licencia recursiva corregida (415 paquetes en integración; antiguo 352 solo raíz), avisos LGPL Linux explícitos sin relajar controles.
- [Registro de 24 hallazgos](f0/AP-006-registro-auditoria.md), [acta F0](f0/AP-006-acta-gate-f0.md). No cambiar estados sin nueva evidencia. Oracle histórico 117/117 no sustituye pruebas de producto.
- Omisión histórica de trailer en commit documental AP-008 `0dfe839` registrada sin reescribir historial. Auditor independiente inicial AP-008/AP-016 sí existió; revisión final posterior fue separada del coordinador.
