# Registro de la auditoría independiente de `d60c44f` — cotejo de los 24 hallazgos

| Campo | Valor |
|---|---|
| Fecha | 2026-11-30 (actualizado con el mandato de ejecución autónoma) |
| Auditoría | Independiente sobre `integration/f0` en `d60c44f`: **GO WITH CONDITIONS** (3 P0, 10 P1, 11 P2) |
| IDs | Los del auditor (`P0-n`, `P1-n`, `P2-n`), tal como figuran en el mandato del 2026-11-30. El informe original sigue sin estar en el repositorio |
| Estados | **RV** resuelto y verificado (evidencia mecánica reproducible) · **RR** resuelto, pendiente de revisión independiente · **AP** aplazado a ticket concreto (con criterio de aceptación en el backlog) · **BL** bloqueante |

> Regla: un hallazgo solo es **RV** si existe una comprobación reproducible. Todo lo escrito y verificado únicamente por el mismo agente que lo corrigió es **RR**.

## 1. P0

| ID | Hallazgo | Estado | Corrección / evidencia |
|---|---|---|---|
| P0-1 | Criterios contradictorios del Gate F0 (`P-05`, `P-06`, `P-08`) | **RR** | Criterio único en [acta](AP-006-acta-gate-f0.md); `P-05`/`P-06`/`P-08` hipótesis autorizadas (D-F0-1..3). Alineados `AP-001-05/06`, `AP-002a`, `AP-002b`, `AP-005-00/05`, `ADR-001/008/009/010`, `06-BACKLOG`, `07-TESTING`. Tras la auditoría independiente se corrigieron los restos que citaba |
| P0-2 | Pruebas Safari/Firefox/NVDA/VoiceOver pendientes y cierre visual de `AP-002b` | **AP** | `P-30` → `AP-015a`/`AP-052`; `P-31` → `AP-022`/`AP-052`; cierre visual de `AP-002b` → antes de `AP-015a` (acta §2.3; criterios en `06-BACKLOG` y `backlog.csv`). Hasta entonces no se afirma compatibilidad ni accesibilidad con lector |
| P0-3 | Integridad de la base Git, BOM de `backlog.csv`, reconciliación con `origin/main` | **RV** | `git rev-list --left-right --count origin/main...HEAD` → `0 N`; merge `7ae77a3` con árbol idéntico a `d60c44f`; BOM `EF BB BF` verificado byte a byte; 0 marcadores de conflicto |

## 2. P1

| ID | Hallazgo | Estado | Corrección / evidencia |
|---|---|---|---|
| P1-1 | Estados, fechas reales, hitos y progreso del motor | **RR** | `engine-contract 1.1.1`; 90 casos de `1.1.0` intactos + 15 nuevos; oráculo 117/117; `AP-004` distingue la aprobación de `1.1.0` de la validación de `1.1.1` y documenta la compatibilidad; `CHECK` de `task` en `05`; reabrir borra `actualFinish` (PRD). Sin revisión humana de los casos nuevos |
| P1-2 | Rendimiento real del motor sin demostrar | **AP** | `AP-019`: microbenchmark del motor completo (1.000/2.000, ≤ 50 ms p95) antes de `AP-022`; `AP-016` mide solo calendario (precisión de alcance por mandato 2026-12-01) |
| P1-3 | Limitaciones metodológicas de los benchmarks del Gantt | **AP** | Documentadas en `AP-003 §3.1`; `AP-022`/`AP-023`/`AP-052`: medición E2E real reproducible, `N ≥ 120` frames, 2.000 vínculos con índice espacial |
| P1-4 | Escalada por membresías y `capabilityOverrides` | **RR** | Sin `capabilityOverrides`; `addedBy`/`updatedBy`; `project_creation` solo en la transacción de alta (`createdXid`); transferencia de propiedad; asignar y retirar/degradar con la misma regla; grants a equipos, `approvedBy`, break-glass (≤ 72 h, aprobador con la capability), `delegable` y revocación en cascada; bloqueo `FOR UPDATE`; riesgo de cuentas duplicadas aceptado. Implementación y pruebas en `AP-008`/`AP-011b`/`AP-013` |
| P1-5 | PostgreSQL, cookie y enum de auditoría | **RV** | `grep` de `16/17`, `postgres:16`, `__Host-sid` → 0 fuera de este registro; PostgreSQL 17, `__Host-asserta_sid`, `ALLOW/DENY/ERROR` en `RF-14`, `05`, `ADR-004`, `ADR-008`, `AP-005-02` |
| P1-6 | Versiones y licencias | **RV** | Reproducido en `AP-007`: local (`pnpm audit` 0, `license:check` 347 paquetes, SBOM) y **en GitHub Actions** (run 46383370824, `supply-chain` y `quality` en `success`). Persisten R-A..R-C como riesgos menores |
| P1-6 | Versiones y licencias | **RR** | Evidencia histórica de AP-007 conservada. El 2026-12-01 se detectó que licenses list sin recursive inspeccionaba solo la raíz: corregido a `--recursive --include-workspace-root`, 415 paquetes/13 licencias en integración, exit 0; 418 con OIDC de AP-009, exit 0. Audit 0 y avisos conservados. Revisión final independiente pendiente; ver AP-007-seguimiento-2026-12-01.md |
| P1-7 | Revocación de accesos mediante Entra y Graph | **AP** | `ADR-004 §3`: ventana residual explícita (baja local inmediata; Entra ≤ 15 min; tope 30 min/8 h); implementación y `ST-03`/`ST-07` con simulador en `AP-009`. Pendientes `P-09/32/33/37` |
| P1-8 | Exposición de información económica mediante auditoría | **RR** | `audit_event.diff` sin valores económicos; nueva tabla `economic_history` (misma transacción, `financial.read`) como única fuente de valores para `RF-33`; `05`, `ADR-008`, `RF-33`, `AP-012` |
| P1-9 | Pruebas del piloto sobre funcionalidades inexistentes | **RR** | `AP-057` limitado a las `ST` aplicables al piloto; el resto pasa a `AP-051` (`06-BACKLOG`, `backlog.csv`) |
| P1-10 | Divergencias entre mockups y especificación | **AP** | Lista concreta en §5. Bloqueante **solo** para `AP-015a`; sin efecto en `AP-007`/`AP-008` |

## 3. P2

| ID | Hallazgo | Estado | Corrección / evidencia |
|---|---|---|---|
| P2-1 | Recuentos inconsistentes | **RR** | 61 filas (md y csv), 105 casos dorados, 25 códigos, 117 tests, 13 propiedades `PR` |
| P2-2 | Enlaces absolutos locales | **RV** | `grep "file:///"` → 0 (fuera de este registro); comprobador de enlaces relativos: 0 rotos |
| P2-3 | Cabeceras desactualizadas | **RR** | `01`..`07`, `ADR-001..010` y `README` con «rev. 2026-11-30»; `AP-004` (estado 1.1.0 aprobado / 1.1.1 validado); `AGENTS.md` v1.2 |
| P2-4 | Independencia limitada del oráculo | **AP** | `AP-016`: oráculo independiente de calendario; `AP-018`/`AP-019`/`AP-027`: resto del motor; revisión humana de casos sigue pendiente |
| P2-5 | Pruebas matemáticas sobre grafos pequeños | **AP** | `AP-018`/`AP-019`/`AP-027`: propiedades `fast-check` sobre grafos hasta 1.000 nodos; `AP-016` cubre calendario, sin grafo |
| P2-6 | Reproducibilidad del benchmark | **AP** | `AP-016` (calendario), `AP-019` (motor completo), `AP-023`, `AP-052`: semilla fija, calentamiento, `N` mínimo, hardware y versiones registrados, script versionado |
| P2-7 | Commits accidentales sobre `main` | **AP** | El historial no se reescribe. Mitigación: protección de rama en `main`/`integration/*` (IT/propietario del repositorio) y PR obligatorio; registrado en `PROJECT-STATUS` |
| P2-8 | Ramas históricas pendientes de limpieza | **RR** | 5 ramas locales ya integradas eliminadas con `git branch -d`; `feat/AP-005-threat-model` y las ramas remotas se conservan hasta revisión humana |
| P2-9 | Precisión de `ST-03` y `ST-17` | **RR** | Reescritos en `AP-005-05` con comprobaciones concretas |
| P2-10 | Constraints de preferencias y pruebas de migraciones | **RR** | Plan de `AP-008`: enums y catálogos cerrados, upgrade con datos, expand-contract. Implementación en `AP-008` |
| P2-11 | Discrepancias entre informes y archivos reales | **RR** | Registro reescrito con los IDs del auditor; el plan usa `R-A..R-C`; cifras recalculadas desde los archivos |

## 4. Riesgos y limitaciones adicionales registrados

| ID | Riesgo | Ticket | Condición |
|---|---|---|---|
| R-A | `eslint 9.39.5` figura *deprecated*; `eslint 10` incompatible con `eslint-config-next 16.4.6` | `AP-007` | No bloquea; revisar al admitir `eslint 10` |
| R-B | Digest de `postgres:17.11-alpine3.24` sin resolver (imagen no descargada) | `AP-007` | Criterio de cierre de `AP-007` |
| R-C | `pnpm sbom`/`licenses` probados con `pnpm 12.6.0`, no `12.21.0` | `AP-007` | Verificar al fijar `packageManager` |
| R-D | `@axe-core/playwright` (`MPL-2.0`) fuera de `AP-007` | `AP-015a` | Alta con registro de licencia |
| R-E | `@img/sharp-win32-x64` resuelve a `0.35.6` | `AP-007` | `license:check` y `THIRD_PARTY_NOTICES.md` |
| R-F | `P-01`/`P-02` sin designar | `AP-001`, `AP-035` | No bloquea el andamiaje técnico |

## 5. Divergencias mockup ↔ especificación (P1-10)
Detectadas por la auditoría independiente (2026-11-30). **Se resuelven antes de `AP-015a`**; no cambian el producto de `AP-007`/`AP-008`. «M» = el mockup debe cambiar; «E» = la especificación debe cambiar.

| # | Dónde | Divergencia | Prevalece |
|---|---|---|---|
| 1 | `proyectos.html` alta | Propietario elegible; la especificación fija creador = propietario inicial | M (PRD §6.2 ya corregido) |
| 2 | `ajustes-proyecto.html` break-glass | Duraciones 4/24/48 h; especificación: 8 h por defecto, 72 h máx.; falta selector de capability y flujo `access_request` | M |
| 3 | `admin.html`, `data-ext.js` | Capabilities inexistentes (`project.write`, `team.capacity.read`), roles de miembro como grants, `platform.admin` concediendo propiedad y `financial.read`; faltan `includesRestricted`, `reason`, `expiresAt`, aprobador; cita ADR-003 en vez de ADR-004 | M |
| 4 | `ajustes-proyecto.html` | «financial.read: Concedido» por miembro (visual de `capabilityOverrides`); debe mostrar grants con origen, aprobador y caducidad; presupuesto exige `financial.write` | M |
| 5 | `proyectos.html` | Estados `activo/en_riesgo/archivado`; especificación: `borrador/activo/en pausa/completado/archivado` (`en_riesgo` es salud) | M |
| 6 | `cartera.html` | Salud con «desviación de presupuesto > 15 %» (no está en PRD §7 y filtra datos económicos); faltan sobrecarga, bloqueada y estado gris | M |
| 7 | `auditoria.html` | Filtro solo `ALLOW/DENY`; falta `ERROR` | M |
| 8 | `recursos.html` | Umbral fijo > 8 h/día; debe derivarse del calendario del recurso | M |
| 9 | `kanban.html` | Hitos admitidos en En curso/Bloqueada (viola `MILESTONE_STATUS`); recogido en `AP-025` | M |
| 10 | Pantallas ausentes | `/projects/:id/history` (PRD lista 18 rutas, `AP-002b` entrega 17), campo `priority`, reabrir con motivo, alta/baja de miembros y transferencia de propiedad, selector de rol Dirección/Lector/Responsable de recursos | M |
| 11 | `horas.html` | «Hoja semanal» como unidad de aprobación; `05` modela `time_entry` por entrada | E (definir el agregado semanal en `AP-039`) |
| 12 | `tarea.html`, `data-ext.js` | Historial con «82,00 → 84,50 €/h»: válido ahora, se lee de `economic_history` | — (resuelto por P1-8) |
| 13 | Especificación | Faltaba la regla de no autoaprobación de horas | E (añadida en `05`, `time_entry`) |

## Reconciliacion P1-10 en AP-015a (2026-12-04)

[Registro por cada divergencia, fuentes y verificaciones](AP-015a-reconciliacion.md). Se corrigen propuestas contradictorias en el prototipo antes de adoptar el shell. P-15/AP-011b y agregado AP-039 conservan su bloqueo y controles inoperables, sin aprobarlos. Historial como pantalla18 a?adida a la fuente actual; galeria historica17 sin alterar su evidencia. Shell producto y capturas locales en [entrega AP-015a](AP-015a-entrega.md); cierre visual humano y P-30 siguen pendientes.
