# Estado del proyecto â€” punto de recuperaciÃ³n

Actualizado: 2026-12-03. Fuente de recuperaciÃ³n; comprobar siempre Git antes de continuar.

## Estado real y siguiente trabajo

- F0 cerrada tÃ©cnicamente, F1 en curso. Sin despliegue ni certificaciÃ³n ENS.
- El responsable humano `BilalGates` fusionÃ³ [PR #6](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/6) (AP-008/AP-016) y [PR #7](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/7) (sesiones AP-009.1). `origin/main`: `f929730`; CI histÃ³rica de eabb756 [46647680057](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/46647680057) success. El agente no ejecutÃ³ esos merges.
- ContinuaciÃ³n AP-009.2/.3 en `feat/AP-009-oidc-sessions`, worktree `C:/repositorios/gantt/wt/ap009`: OIDC/Graph, rutas `/api/v1`, simuladores aislados y pruebas completas sintÃ©ticas. [Entrega y revisiÃ³n](f0/AP-009-entrega.md), [plan](f0/AP-009-plan.md). [PR #8 fusionada](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/8) hacia main; la #7 ya estÃ¡ cerrada. PR #8 fusionada por el humano en 0ae6d67; CI de implementaciÃ³n 46679540093 success.
- El checkout raÃ­z fue cambiado externamente a main: conservarlo limpio. Escribir cÃ³digo solo en el worktree del ticket. `integration/f1` conserva las bases verificadas; no hacer merges amplios de ramas ya incorporadas por el humano.
- AP-010 entregado tÃ©cnicamente en feat/AP-010-user-administration (worktree ap010), [PR #12 fusionada por el humano](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/12) (base #11 tambiÃ©n fusionada); CI main [46832330594](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/46832330594) success. [Plan](f0/AP-010-plan.md), [entrega](f0/AP-010-entrega.md). Siguiente AP-011a/b, AP-012, AP-013, AP-014, AP-015a/b. Leer requisitos/modelo/ADR antes de cada ticket, plan crÃ­tico sin espera de aprobaciÃ³n ordinaria.

## Continuidad AP-011a (2026-12-02)

- Implementado en worktree ap011a, rama feat/AP-011a-central-authorization. [Plan](f0/AP-011a-plan.md), [entrega](f0/AP-011a-entrega.md). [PR #13 fusionada por BilalGates](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/13), base main con #11/#12 fusionadas por BilalGates; Merge humano f929730 confirmado por API el2026-12-03; sin merge a main por el agente.
- 247 unitarias/102 fixtures futuros omitidos; security168; integraciÃ³n152 PostgreSQL17.11; E2E Next4 y auth13; lint/typecheck/build/generate sin drift/install congelado/audit0/license418/SBOM: exit0.
- Auditor independiente /root/audit detectÃ³ y verificÃ³ por inspecciÃ³n correcciones P1 de instantÃ¡nea SQL Ãºnica y microsegundos PostgreSQL; regresiones reales del coordinador pasadas. No se afirma carrera con barrera. Retirado evaluador duplicado de AP-010; A3 respetado con callback server-side y contratos compartidos.
- AP-011b break-glass: laguna normativa elevada ([cuestiÃ³n](f0/AP-011b-cuestion-break-glass.md)): modelo exige tres identidades distintas, flujo no identifica concedente. Sin relajar CHECK ni simular aprobaciÃ³n; pendiente P-15. Seguir AP-012 independiente y partes no bloqueadas de AP-011b.

## Continuidad AP-012 (2026-12-03)

- Completado t?cnicamente en feat/AP-012-audit-outbox, worktree C:/repositorios/gantt/wt/ap012. [Plan](f0/AP-012-plan.md), [entrega y revisi?n separada no independiente](f0/AP-012-entrega.md). PR y CI remota pendientes de registrar.
- Contrato audit/outbox cerrado, migraciones0005/0006, historial econ?mico exacto append-only, escritor transaccional usado en administraci?n y lectores server-side con permisos separados. Sin nuevas dependencias, UI ni worker.
- Lint/typecheck/build exit0;360 unitarias/102 fixtures futuros omitidos;281 seguridad;250 integraci?n PostgreSQL17.11;4 Chromium Next y13 OIDC/Graph. Audit0 vulnerabilidades/license418/install congelado/generate sin drift: exit0. Fallos iniciales y correcciones en entrega.
- Docker inicialmente detenido y .env ausente; Docker Desktop iniciado y creado contenedor aislado asserta-ap012-verify puerto55433. Credenciales solo en .env ignorado del worktree. Contenedor anterior5432 preservado. Tests crean/borran solo sus bases sint?ticas aleatorias.
- Revisi?n separada del autor, no independiente. P-34/P-35 sin ratificar: no hashchain ni retenci?n/purga autom?tica. AP-011b break-glass sigue bloqueado por cuesti?n normativa/P-15. Siguiente AP-013 y partes no bloqueadas AP-011b; leer requisitos/ADR y preparar plan.

## Evidencia local AP-010 (2026-12-02)

- pnpm lint/typecheck/test/build/test:e2e: exit 0; 196 unitarias, 102 fixtures futuros omitidos, 4/4 Chromium Next. Security 117/117, integraciÃ³n 140/140 PostgreSQL 17.11 real, exit 0. RegresiÃ³n OIDC/Graph Chromium 13/13 de la sesiÃ³n anterior, sin presentarla como E2E administrativo positivo.
- Auditor independiente /root/audit: sin P0/P1 confirmados por lectura. P2 de nombre de equipo corregido a409 y regresiones PostgreSQL ampliadas. ST-11 protege operaciones locales; Graph y caducidades externas pueden dejar cero admins. Grupos con grants sin alta hasta AP-011b/AP-013; sin aprobar ST-05 por anticipado.
- Base reparada #11: CI [46831327151](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/46831327151), quality/database/supply-chain/e2e success. Main b0750fb tenÃ­a CI failure, reparaciÃ³n fusionada por el humano en c2f133f. Sin dependencias nuevas ni migraciones AP-010.
- Bloqueo de crÃ©ditos del 2026-12-01 superado; artefactos test-results/AP-010-RECOVERY.md y pending.patch de raÃ­z son histÃ³ricos. Parche aplicado y probado; seguir este estado versionado.

## Evidencia local AP-009

- `pnpm lint`, `pnpm typecheck`, `pnpm test`: exit 0; **160 pasados, 102 omitidos** (fixtures de motor todavÃ­a no implementado; no son autenticaciÃ³n omitida).
- `pnpm test:security`: exit 0, **88 pruebas de autenticaciÃ³n**; todavÃ­a no representa toda ST-01..23 de fases futuras.
- `pnpm test:integration`: exit 0, **125/125**, PostgreSQL **17.11** real, roles limitados y bases temporales sintÃ©ticas.
- `pnpm test:auth:e2e`: exit 0, **13/13 Chromium**, proveedor OIDC RSA/PKCE y Graph HTTP locales, repositorios reales y reloj inyectable. Incluye replay/fijaciÃ³n, revocaciÃ³n y polÃ­ticas explÃ­citas de caÃ­da Graph.
- `pnpm build` y `pnpm test:e2e`: exit 0; cuatro pruebas sobre Next de producciÃ³n, sin ruta de simulador ni identidad por cabecera/query. El primer build fallÃ³ por importar migradores desde el barrel DB; corregido con entrada pÃºblica `@asserta/database/auth`.
- `pnpm audit --audit-level=low`: exit 0, 0 vulnerabilidades; `pnpm license:check`: exit 0, 418 paquetes/13 licencias; SBOM CycloneDX generado con `--out` (primer intento `--output`, exit 1, corregido).
- `pnpm install --frozen-lockfile` y `pnpm db:generate`: exit 0, sin drift. Gitleaks sobre historial: 61 commits, 0 secretos, exit 0. El escaneo de directorio detectÃ³ ocho claves efÃ­meras solo en .next ignorado; no se relajÃ³ allowlist.
- RevisiÃ³n separada del coordinador, **no independiente**: subagentes anteriores agotaron crÃ©ditos del workspace. Carrera de sesiÃ³n creada despuÃ©s del corte Graph corregida con marca monotÃ³nica persistida y bloqueo del usuario; regresiÃ³n PostgreSQL positiva/negativa. No simular aprobaciÃ³n humana o corporativa.

## Bloqueos externos

| DecisiÃ³n | Responsable | Impacto |
|---|---|---|
| P-09/P-32/P-33/P-37 | IT + Seguridad | Tenant/assignment required, consentimiento User.Read.All y polÃ­ticas de sesiÃ³n/caÃ­da sin ratificar; AP-009 solo verificado con simuladores. ProducciÃ³n exige configuraciÃ³n explÃ­cita, sin valores permisivos por defecto. |
| P-01/P-02 | DirecciÃ³n | Cierre formal AP-001 y go/no-go AP-035 |
| P-15 | Seguridad | ParÃ¡metros de break-glass AP-011b |
| P-08/P-07/P-36 | IT + Seguridad | Hosting y RPO/RTO, AP-058/AP-053 |
| P-21/P-22 | IT y propietarios | Jira/Teams reales; continuar con mocks |
| P-10/P-11/P-12 | Finanzas | PolÃ­ticas econÃ³micas; solo datos sintÃ©ticos |
| P-05/P-06/P-35 | Seguridad/DPD | Controles y piloto real; sin declaraciÃ³n ENS |
| ProtecciÃ³n de main | Propietario del repo | P2-7 pendiente de verificaciÃ³n |
| AP-002b/P-30/P-31 | Responsable tÃ©cnico/IT | Cierre visual, Safari/Firefox y lectores antes de AP-015a/AP-022/AP-052 |

## RecuperaciÃ³n y lÃ­mites

1. Leer este archivo, AGENTS.md, README, backlog y fuentes del ticket. `git fetch origin`, `git status`, `git log --oneline -5 origin/main`, `git worktree list`.
2. No borrar worktrees/ramas con trabajo ni volÃºmenes previos. AP-008/AP-016 originales se conservan. Docker adicional `asserta-ap008-verify`, puerto 55432; original en 5432 preservado. Pruebas crean y eliminan Ãºnicamente su base temporal aleatoria.
3. Sandbox: escrituras en worktrees externos, almacÃ©n pnpm y pipe Docker necesitan ejecuciÃ³n tÃ©cnica escalada. No cuentan como pruebas pasadas los intentos denegados.
4. Sin force-push, reescritura, merge a main por el agente, despliegue, tenants/credenciales reales, datos clÃ­nicos ni firmas simuladas. Firma SSH local indisponible: override de firma por comando, sin cambiar configuraciÃ³n. Commits con trailer solicitado.
5. PR por API GitHub usando el credential helper estÃ¡ndar con secreto solo en memoria de proceso, nunca mostrado ni guardado. No hay GH_TOKEN ni gh. PR #6/#7 creadas asÃ­ y fusionadas por el humano; no repetir la afirmaciÃ³n histÃ³rica de que era imposible abrirlas.
6. RevisiÃ³n automÃ¡tica rechazÃ³ un merge amplio de integration/f1 en AP-009 por introducir cambios ajenos al ticket. No se ejecutÃ³. DespuÃ©s de abrir PR #8, GitHub confirmÃ³ conflictos Ãºnicamente documentales con origin/main (nueve archivos, sin cÃ³digo); se autorizÃ³ y realizÃ³ merge normal de la base oficial, conservando ambas evidencias. No hubo merge a main por el agente.

## Evidencia histÃ³rica y hallazgos

- [AP-008](f0/AP-008-entrega.md): 108 pruebas PostgreSQL iniciales. [AP-016](f0/AP-016-entrega.md): calendario, Node/Chromium, 50 muestras/20 calentamiento; cobertura ramas 95,45 %. Benchmark motor completo reservado a AP-019.
- [Seguimiento AP-007](f0/AP-007-seguimiento-2026-12-01.md): CI 9f9a76f completa verde, licencia recursiva corregida (415 paquetes en integraciÃ³n; antiguo 352 solo raÃ­z), avisos LGPL Linux explÃ­citos sin relajar controles.
- [Registro de 24 hallazgos](f0/AP-006-registro-auditoria.md), [acta F0](f0/AP-006-acta-gate-f0.md). No cambiar estados sin nueva evidencia. Oracle histÃ³rico 117/117 no sustituye pruebas de producto.
- OmisiÃ³n histÃ³rica de trailer en commit documental AP-008 `0dfe839` registrada sin reescribir historial. Auditor independiente inicial AP-008/AP-016 sÃ­ existiÃ³; revisiÃ³n final posterior fue separada del coordinador.

## Incidencia de merges del 2026-12-02

Main b0750fb (PR #9/#10 humanas) introdujo duplicados sintÃ¡cticos en JSON/tests y filas AP-007/008/009/016 repetidas en backlog. Rama fix/AP-007-main-merge-repair: se retiran solo fragmentos duplicados, conservando migraciones 0000..0004 y comandos reales. Se recupera este punto de estado actualizado; los documentos histÃ³ricos siguen Ã­ntegros en Git. AP-010 tiene commits 7d66d0d/991f1b2 y merge de dependencia #11, arreglo E2E aplicado. No hay merge a main por el agente. No integrar main por el agente.
