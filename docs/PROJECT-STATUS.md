# Estado del proyecto — punto de recuperación

Actualizado: 2026-12-04. Fuente de recuperación; comprobar siempre Git antes de continuar.

## Estado real y siguiente trabajo

- Continuidad actual: AP-015a shell C e inicio personal en feat/AP-015a-asserta-shell, worktree C:/repositorios/gantt/wt/ap015a, base origin/mainc7e0d88 (PR21 integrada externamente). [Plan](f0/AP-015a-plan.md), [entrega](f0/AP-015a-entrega.md), [reconciliacion P1-10](f0/AP-015a-reconciliacion.md). Verificacion local final completada; [PR #23 abierta hacia main](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/23), implementacion fa87be4 subida. AP-015a sigue abierto por cierre visual humano, Safari real/versiones IT P-30 y asignaciones AP-038. Siguiente trabajo tecnico AP-022/AP-024, sin merge ni despliegue. Instruccion expresa: autonomia de ejecucion, abrir PR y no esperar ni seguir CI.
- Continuidad actual: AP-020 rollup entregado técnicamente y gate integrado AP-019 verificado localmente; PR #19 fusionada externamente en065666e; CI8aff831 verde. Siguiente AP-017 genérico y después AP-021; AP-014 sigue abierto para persistencia.
- Continuidad actual: AP-021 preview/commit y persistencia AP-014 verificados localmente en feat/AP-021-plan-preview-commit, worktree C:/repositorios/gantt/wt/ap021; [PR #21 abierta hacia main](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/21), implementación3eb484a. PR20 integrada externamente en origin/main0bd6b6a (fetch verificado); sin merge por agente. AP-017 conserva editor visual pendiente; cambio de calendario conectado en AP-021. Siguiente AP-015a shell y después AP-022/AP-024. Por instrucción expresa no esperar ni seguir CI.

- F0 cerrada técnicamente, F1 en curso. Sin despliegue ni certificación ENS.
- El responsable humano `BilalGates` fusionó [PR #6](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/6) (AP-008/AP-016) y [PR #7](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/7) (sesiones AP-009.1). `origin/main`: `93c1545`; CI histórica de eabb756 [46647680057](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/46647680057) success. El agente no ejecutó esos merges.
- Continuación AP-009.2/.3 en `feat/AP-009-oidc-sessions`, worktree `C:/repositorios/gantt/wt/ap009`: OIDC/Graph, rutas `/api/v1`, simuladores aislados y pruebas completas sintéticas. [Entrega y revisión](f0/AP-009-entrega.md), [plan](f0/AP-009-plan.md). [PR #8 fusionada](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/8) hacia main; la #7 ya está cerrada. PR #8 fusionada por el humano en 0ae6d67; CI de implementación 46679540093 success.
- El checkout raíz fue cambiado externamente a main: conservarlo limpio. Escribir código solo en el worktree del ticket. `integration/f1` conserva las bases verificadas; no hacer merges amplios de ramas ya incorporadas por el humano.
- AP-010 entregado técnicamente en feat/AP-010-user-administration (worktree ap010), [PR #12 fusionada por el humano](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/12) (base #11 también fusionada); CI main [46832330594](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/46832330594) success. [Plan](f0/AP-010-plan.md), [entrega](f0/AP-010-entrega.md). Siguiente AP-011a/b, AP-012, AP-013, AP-014, AP-015a/b. Leer requisitos/modelo/ADR antes de cada ticket, plan crítico sin espera de aprobación ordinaria.

## Continuidad AP-011a (2026-12-02)

- Implementado en worktree ap011a, rama feat/AP-011a-central-authorization. [Plan](f0/AP-011a-plan.md), [entrega](f0/AP-011a-entrega.md). [PR #13 fusionada por BilalGates](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/13), base main con #11/#12 fusionadas por BilalGates; Merge humano f929730 confirmado por API el 2026-12-03; sin merge a main por el agente.
- 247 unitarias/102 fixtures futuros omitidos; security168; integración152 PostgreSQL17.11; E2E Next4 y auth13; lint/typecheck/build/generate sin drift/install congelado/audit0/license418/SBOM: exit0.
- Auditor independiente /root/audit detectó y verificó por inspección correcciones P1 de instantánea SQL única y microsegundos PostgreSQL; regresiones reales del coordinador pasadas. No se afirma carrera con barrera. Retirado evaluador duplicado de AP-010; A3 respetado con callback server-side y contratos compartidos.
- AP-011b break-glass: laguna normativa elevada ([cuestión](f0/AP-011b-cuestion-break-glass.md)): modelo exige tres identidades distintas, flujo no identifica concedente. Sin relajar CHECK ni simular aprobación; pendiente P-15. Seguir AP-012 independiente y partes no bloqueadas de AP-011b.

## Continuidad AP-012 (2026-12-03)

- Completado técnicamente en feat/AP-012-audit-outbox, worktree C:/repositorios/gantt/wt/ap012. [Plan](f0/AP-012-plan.md), [entrega y revisión separada no independiente](f0/AP-012-entrega.md). [PR #14 fusionada por BilalGates](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/14); CI de implementación c4be60b [47059289459](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/47059289459) success en quality/supply-chain/database/e2e; PR #14 fusionada por BilalGates en ac75a82, confirmado por API en esta sesión; sin merge por el agente.
- Contrato audit/outbox cerrado, migraciones 0005/0006, historial económico exacto append-only, escritor transaccional usado en administración y lectores server-side con permisos separados. Sin nuevas dependencias, UI ni worker.
- Lint/typecheck/build exit 0; 360 unitarias/102 fixtures futuros omitidos; 281 seguridad; 250 integración PostgreSQL 17.11; 4 Chromium Next y 13 OIDC/Graph. Audit 0 vulnerabilidades/license 418/install congelado/generate sin drift/SBOM: exit 0. Fallos iniciales y correcciones en entrega.
- Docker inicialmente detenido y .env ausente; Docker Desktop iniciado y creado contenedor aislado asserta-ap012-verify puerto 55433. Credenciales solo en .env ignorado del worktree. Contenedor anterior 5432 preservado. Tests crean/borran solo sus bases sintéticas aleatorias.
- Revisión separada del autor, no independiente. P-34/P-35 sin ratificar: no hashchain ni retención/purga automática. AP-011b break-glass sigue bloqueado por cuestión normativa/P-15. Siguiente AP-013 y partes no bloqueadas AP-011b; leer requisitos/ADR y preparar plan.

## Continuidad AP-013 (2026-12-03)

- Entrega técnica en feat/AP-013-projects-memberships, worktree C:/repositorios/gantt/wt/ap013, base oficial ac75a82. [Plan](f0/AP-013-plan.md), [entrega y revisión separada no independiente](f0/AP-013-entrega.md). [PR #15 fusionada por BilalGates](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/15); CI de implementación d24ab0f [47066209693](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/47066209693) success en quality/supply-chain/database/e2e; PR15 fusionada por BilalGates en56a87d8, confirmado por API en esta sesión; sin merge por el agente.
- API proyectos/membresías, revisión409, visibilidad/equipo solo owner con confirmación, archivo/restauración sin inventar estado, creación owner inicial y calendario compartido. P-27 resuelta expresamente por el usuario: elegir sustituto o null explícito/auditado, guardado atómicamente con tareas, sesiones, membresía y evidencia.
- Lint/typecheck/build exit0;407 unitarias/102 fixtures futuros omitidos;328 seguridad;274 integración PostgreSQL17.11 (24 AP-013);5 Chromium Next y15 OIDC/Graph/HTTP producto, ejecutados en serie. Audit0 vulnerabilidades/license418/generate sin drift/install congelado/SBOM exit0. Lock solo añade enlace workspace existente web→engine.
- Revisión corrigió revocación de sesiones y carrera con baja Graph del actor; barreras PostgreSQL observadas y rollback tardío de outbox verificados. Migración0007 amplía solo catálogo seguro de audit, sin cambiar tablas/permisos/historial. Entorno .env ignorado reutiliza PostgreSQL sintético puerto55433, contenedores/volúmenes previos preservados.
- Calendario y fechas de plan con tareas exigen preview futuro AP-017/AP-021; no cambios silenciosos de derivados. Transferencia añade otro owner sin modificar el rol propio ni permitir retirada de iguales. En aquella entrega P-15/P-28 seguían pendientes; P-28 se resuelve en AP-014.1, más abajo. Sin gates corporativos aprobados. Siguiente previsto entonces: AP-014 y AP-015a.

## Continuidad AP-014.1 (2026-12-03)

- Base técnica en feat/AP-014-task-domain, worktree C:/repositorios/gantt/wt/ap014, base56a87d8. [Plan](f0/AP-014-plan.md), [entrega parcial y revisión separada no independiente](f0/AP-014-entrega.md). [PR #16](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/16) fusionada externamente en d8c820e, verificado por API al iniciar AP-018. CI de implementación 84ffb0b [47077945191](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/47077945191) success en quality/supply-chain/database/e2e. El commit posterior solo registra esta evidencia; no se atribuye a ese commit la CI anterior. Sin merge ni despliegue por el agente.
- P-28 resuelta expresamente por el usuario: miembros responsables/colaboradores solo estado/progreso, sin fechas/dependencias/estimado; horas propias RF-20 futura. Viewer sigue solo lectura. Contratos y CRUD WBS puros, claves exactas, coherencia de hechos y API consulta/metadatos/reordenación sin impacto. No hay fechas ficticias ni borrador persistente.
- AP-014 permanece En curso. Fechas/clases, creación/archivo, cambio de padre y rollup requieren AP-018..021; base AP-014.1 habilita inputs/WBS para AP-018 sin esperar al cierre de su persistencia. Backlog refleja esos controles, sin retirar criterios ni añadir filas de alcance.
- Lint/typecheck/build exit0;514 unitarias/102 fixtures futuros omitidos;435 seguridad;292 PostgreSQL17.11 (18 AP-014);5 Chromium Next y17 OIDC/Graph/HTTP producto en serie. Audit0 vulnerabilidades/license418/generate sin drift/install congelado/SBOM exit0. Lock solo enlaces workspace existentes. Migración0008 amplía catálogo audit; ninguna tabla nueva ni permiso relajado.
- Revisión corrigió normalización de colaboradores ajenos, campos derivados de grupos, UUID canónicos, revisión de proyecto explícita y sesiones de miembros afectados. Barreras PostgreSQL observadas para edición concurrente y nuevo responsable desactivado durante espera. Fallo tardío de outbox revierte estado/relaciones/sesiones/evidencia.
- Hallazgo D-08 resuelto y verificado: metadatos de tareas/proyectos/membresía/archivo arrastran conflictos vigentes a la revisión nueva sin borrar históricos ni modificar reconocimiento. Prueba real de7 revisiones con microsegundos exactos y visibilidad en listado/HTTP. No calcula motor ni reconoce conflictos nuevos.
- Entorno sintético previo puerto55433 y .env ignorado, contenedores/volúmenes/checkouts anteriores preservados. P-04/P-15/P-34/P-35 siguen pendientes. Siguiente AP-018 y AP-017; después AP-019/020/021 y cierre AP-014. No declarar completo motor/UX ni ENS.

## Continuidad AP-018 (2026-12-03)

- Rama feat/AP-018-dag-validation, worktree C:/repositorios/gantt/wt/ap018, base d8c820e. [Plan](f0/AP-018-plan.md), [entrega y revisión separada no independiente](f0/AP-018-entrega.md). [PR #17](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/17) fusionada externamente en93c1545, comprobado por API al iniciar AP-019. CI de implementación/corrección 13d174b [47087479058](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/47087479058) success en quality/database/supply-chain/e2e, incluido benchmark nativo. El commit posterior solo registra evidencia; no se atribuye a ese commit la CI anterior. Sin merge ni despliegue por el agente.
- Motor puro:24 validaciones previas, catálogo25 códigos y checker de horizonte posterior para AP-019. WBS iterativa; Kahn con prioridad mínima global por ID, incluso tareas manuales/hechos. Todos los errores ordenados, sin orden parcial; precondiciones de esquema explícitas. No depende del dominio ni implementa scheduling paralelo.
- Regresión596 pasadas/72 fixtures futuros omitidos;30 casos dorados de validación activados sin modificar fixtures.47 unitarias y4 propiedades nuevas, oráculos DFS/barrido/ancestros independientes, hasta1000 nodos y WBS10000. Isomorfía2/2; Node/Chromium idénticos en calendario y231 entradas de validación. Cobertura focalizada y resultados finales en entrega.
- Sin dependencias, DB, endpoints o UI nuevos. Baseline frozen install/test514/typecheck0; lint/typecheck/build0. Fallos y correcciones reales registrados. Revisión separada del autor, no independiente.
- AP-018 habilita AP-019 (fechas y conflictos); horizonte real CAL-07a sigue pendiente de ese cálculo. AP-017 genérico también disponible. AP-014 sigue abierto para persistencia tras AP-021. P-04/P-15/P-34/P-35 pendientes, sin gates corporativos aprobados.

## Continuidad AP-019 (2026-12-03)

- Base forward en feat/AP-019-forward-scheduling, worktree C:/repositorios/gantt/wt/ap019, base93c1545. [Plan](f0/AP-019-plan.md), [entrega y revisión separada no independiente](f0/AP-019-entrega.md). PR/CI remota pendientes de registrar. Sin merge ni despliegue por el agente.
- scheduleForward puro: cuatro clases/cotas, hechos y anclas preservados, restante, hitos, fechas mostradas/avisos, conflictos exactos y newConflicts por tupla; horizonte previo a salida y hash SHA256 canónico isomórfico. Fase forward explícita; no grupos/CPM ficticios ni DB/preview/commit.
- 681 pruebas pasadas/53 fixtures futuros omitidos;19 golden completos activados y28 proyecciones rotuladas sin completar CPM.3/3 Node/Chromium,185 entradas forward. Cobertura focalizada98.25% ramas; lint/typecheck/build0. Fallos y correcciones reales en entrega. Sin dependencias/lockfile nuevos.
- Rendimiento pipeline actual1000/2000: p95 inicial591.32ms rojo; perfil/optimización radix+bitsets y SHA/serialización llevan a40.2035ms con misma huella/checksum/dataset y gate50ms intacto. Artifact CI incluye ambos informes. No se atribuye a motor completo con rollup/CPM.
- AP-019 permanece En curso: base habilita AP-020 y gate integrado se repite después, antes de AP-022. AP-014 sigue abierto hasta AP-021. AP-017 genérico disponible; P-04/P-15/P-34/P-35 y revisión de golden1.1.1 pendientes, sin gates corporativos aprobados.

## Continuidad AP-020 (2026-12-04)

- Rama feat/AP-020-group-rollup, worktree C:/repositorios/gantt/wt/ap020, base92ce661: PR18/AP-019 fusionada externamente, comprobada por API. [Plan](f0/AP-020-plan.md), [entrega y revisión separada no independiente](f0/AP-020-entrega.md). [PR #19](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/19) abierta con implementación3b30695; [CI8aff831 verde](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/47288579775) en los cuatro jobs. Gate remoto rollup p95=15.465769ms,hash/checksum idénticos. Commit posterior solo registra evidencia; no se atribuye a él esa CI. Sin merge ni despliegue por el agente.
- schedulePlan compone forward y rollup iterativo: fechas de hojas incluidos hitos, progreso directo sin mezclar esfuerzo/duración, BigInt/half-up exactos, vacíos null, avisos deadline de grupo. Sin CPM ficticio ni DB/UI/endpoints/dependencias nuevos.
- 701 pruebas pasadas/45 fixtures futuros omitidos; WBS-01..07 y grupo1.1.1 activos sin modificar fixtures; propiedad200 casos con oráculo enumerativo,10000 niveles y límites numéricos. Cobertura focalizada100% ramas55/55. Isomorfía4/4 Node/Chromium,185 entradas rollup; lint/typecheck/build exit0. Fallos reales y correcciones en entrega.
- Gate integrado AP-019 local:1000 filas (900 hojas+100 grupos),2000 vínculos,20 calentamientos/50 muestras, p50=22.6956/p95=33.4762ms,max107.1036,exit0. Dos mediciones previas p95=79.5277/68.0275ms fallaron, conservadas; variabilidad explícita, sin cambiar gate50ms ni input. Forward mantiene hash/checksum y p95=22.3266ms. CI pendiente; no se atribuye a API/CPM completo.
- AP-020 técnico en revisión; AP-019 gate integrado verificado localmente, publicación/CI pendientes. AP-014 sigue abierto hasta AP-021; siguiente AP-017 genérico. P-04/P-15/P-34/P-35 y revisión golden1.1.1 siguen pendientes. Root main y archivo ajeno apps/web/AGENTS.md preservados; trabajo solo en worktree.

## Evidencia local AP-010 (2026-12-02)

- pnpm lint/typecheck/test/build/test:e2e: exit 0; 196 unitarias, 102 fixtures futuros omitidos, 4/4 Chromium Next. Security 117/117, integración 140/140 PostgreSQL 17.11 real, exit 0. Regresión OIDC/Graph Chromium 13/13 de la sesión anterior, sin presentarla como E2E administrativo positivo.
- Auditor independiente /root/audit: sin P0/P1 confirmados por lectura. P2 de nombre de equipo corregido a409 y regresiones PostgreSQL ampliadas. ST-11 protege operaciones locales; Graph y caducidades externas pueden dejar cero admins. Grupos con grants sin alta hasta AP-011b/AP-013; sin aprobar ST-05 por anticipado.
- Base reparada #11: CI [46831327151](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/46831327151), quality/database/supply-chain/e2e success. Main b0750fb tenía CI failure, reparación fusionada por el humano en c2f133f. Sin dependencias nuevas ni migraciones AP-010.
- Bloqueo de créditos del 2026-12-01 superado; artefactos test-results/AP-010-RECOVERY.md y pending.patch de raíz son históricos. Parche aplicado y probado; seguir este estado versionado.

## Evidencia local AP-009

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

## Incidencia de merges del 2026-12-02

Main b0750fb (PR #9/#10 humanas) introdujo duplicados sintácticos en JSON/tests y filas AP-007/008/009/016 repetidas en backlog. Rama fix/AP-007-main-merge-repair: se retiran solo fragmentos duplicados, conservando migraciones 0000..0004 y comandos reales. Se recupera este punto de estado actualizado; los documentos históricos siguen íntegros en Git. AP-010 tiene commits 7d66d0d/991f1b2 y merge de dependencia #11, arreglo E2E aplicado. No hay merge a main por el agente. No integrar main por el agente.

## Recuperación tras merge externo AP-020

2026-12-04: PR #19 confirmada por API como merged en `065666eb6f4b0246e5ef9d108d2a9f11889eb9bd`, sin merge por el agente. La publicación documental `66fb5c7` ocurrió después del merge y recreó normalmente la rama remota de trabajo; ese commit y este registro no se presentan integrados en main. Conservarlos para incorporar evidencia al siguiente ticket, sin borrar ni reescribir historial. AP-020 cerrado técnicamente y gate integrado AP-019 verificado local/CI; AP-014 sigue abierto. Siguiente AP-017 genérico sobre main actualizado, antes de AP-021.
## Continuidad AP-017.1 (2026-12-04)

- Base origin/main065666e, PR19 integrada externamente; sin merge por agente. [Plan](f0/AP-017-plan.md), [entrega y revisión separada no independiente](f0/AP-017-entrega.md). Rama feat/AP-017-calendar-versions, worktree C:/repositorios/gantt/wt/ap017. [PR #20 abierta](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/20), implementación f092259.744 pruebas/45 omitidas,478 seguridad,302 integración más11 focalizadas,6 E2E; lint/typecheck/build0. No seguir CI por instrucción expresa del usuario.
- API /api/v1/admin/calendars: creación con versión inicial, listado, consulta y publicación de instantáneas completas; expectedVersion409. Platform.admin org, sesión/Graph/CSRF, validación estricta, evidencia atómica y actor bloqueado frente a bajas Graph. Sin acceso implícito al contenido ni cambio automático del calendario de un proyecto.
- AP-017 En curso: falta editor visual C · Asserta y cambio de calendario con impacto vía AP-021. P-04 continúa pendiente de RRHH; no se han importado calendarios reales. AP-021 puede consumir esta base administrativa genérica, sin declarar cerrado AP-017 ni los gates corporativos. Sin dependencias nuevas ni migraciones, sin despliegue.

## Continuidad AP-021 (2026-12-04)

- [Plan](f0/AP-021-plan.md), [entrega y revisión separada no independiente](f0/AP-021-entrega.md), [OpenAPI](api/plan.openapi.json). Rama feat/AP-021-plan-preview-commit, worktree ap021, base AP-017.1e9a6506; PR20 integrada externamente en0bd6b6a. [PR #21 abierta hacia main](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/21), implementación3eb484a, push normal verificado. No esperar ni seguir CI.
- Preview stateless firmado y commit autoritativo con revisión409, reconocimiento422 por tupla y conservación de microsegundos, idempotencia/reautorización, cancelación sin escrituras. Tareas/WBS/vínculos/calendario y derivados del motor guardados con auditoría/outbox/sesiones/clave atómicamente. P-28 conservada; sin acceso implícito platform.admin. Migración0009 permite nulls solo de grupos y archiva vínculos sin borrar historia; catálogo audit cerrado y escrituras por lotes validadas. Sin dependencias/lockfile nuevos.
- 765 pruebas/45 fixtures futuros omitidos,499 seguridad,321 integración (18 AP-021), lint/typecheck/build/generate sin drift/OpenAPI0. Benchmark1000 filas/2000 vínculos,30 muestras/5 calentamiento: p95 total inicial17814.5967ms rojo; solo conflictos13673.7708ms rojo; lotes completos1391.4153ms y final aislado890.4514ms verde, mismo dataset/umbral2s. Incluye servicio/DB, no HTTP/Graph/20usuarios/UI; no declarar SLO completo.
- AP-014 persistencia técnicamente verificada; AP-021 servidor en revisión, UX Gantt/ST-22 gráfico pendientes AP-022/AP-024. AP-017 sigue abierto por editor visual/P-04 real. Siguiente AP-015a y renderizador; P-15/P-30/P-31/P-34/P-35/gates corporativos intactos. Sin merge/despliegue/ENS.

## Continuidad AP-015a (2026-12-04)

- Shell C e inicio personal real, con GET /api/v1/me/home autorizado, fechas del motor y resumen de lectura de proyectos/tareas. Reconciliacion P1-10 documentada; sin simulador en producto ni preferencias arbitrarias. Administrador puro no hereda contenido.
- General774/45 fixtures futuros omitidos, seguridad508, suite PostgreSQL325 y6 casos home finales (otros321 verificados), OIDC/Graph19, shell33 (Chromium/Firefox/WebKit), Next8. Lint/typecheck/build/frozen install/audit0/license419 exit0. Capturas sinteticas versionadas en docs/f0/assets/ap-015a; revision separada del autor, no independiente.
- AP-015a sigue En curso: D-F0-8 visual humano, P-30 Safari real/versiones IT y asignaciones AP-038. AP-015b preferencias y AP-022/AP-024 renderizador/tabla son el siguiente trabajo tecnico; no se simulan funcionalidades pendientes. Sin merge ni despliegue; no esperar ni seguir CI.

Publicacion AP-015a: [PR #23](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/23) abierta hacia main, implementacion fa87be4. Push normal autorizado; ningun merge/despliegue ni consulta/espera de CI.

## Recuperacion previa a AP-022 (2026-12-04)

PR23 integrada externamente en0a9acdc. Baseline774:772 pasan/2 fallan por import PoC del comprobador ampliado y3 duplicados del backlog tras merge. Correccion en fix/AP-015a-regression-gates, worktree ap022; [plan y evidencia](f0/AP-015a-recuperacion-gates.md). Comprobador trasladado a tests/prototype sin relajar arquitectura; consolidacion solo con criterios iguales. Verificar de nuevo antes de continuar AP-022. Vista local ap015a conservada en3000/3001.

Correccion verificada: [PR #24](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/24), commit41f0e25,774/45 omitidos y35 arquitectura; lint/typecheck/comprobador exit0. Sin seguimiento CI. AP-022 continua sobre esta base local reparada.
