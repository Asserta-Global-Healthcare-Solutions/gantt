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
| P0-1 | Criterios contradictorios del Gate F0 (`P-05`, `P-06`, `P-08`) | **RR** | Criterio único en [acta](AP-006-acta-gate-f0.md); `P-05`/`P-06`/`P-08` son hipótesis autorizadas (D-F0-1..3) con ratificación pendiente; alineados `AP-001-05`, `AP-001-06`, `AP-005-00`, `AP-005-05 §2`, `ADR-008`, `07-TESTING` |
| P0-2 | Pruebas Safari/Firefox/NVDA/VoiceOver pendientes y cierre visual de `AP-002b` | **AP** | `P-30` → `AP-015a`/`AP-052`; `P-31` → `AP-022`/`AP-052`; cierre visual de `AP-002b` → antes de `AP-015a` (acta §2.3; criterios en `06-BACKLOG` y `backlog.csv`). Hasta entonces no se afirma compatibilidad ni accesibilidad con lector |
| P0-3 | Integridad de la base Git, BOM de `backlog.csv`, reconciliación con `origin/main` | **RV** | `git rev-list --left-right --count origin/main...HEAD` → `0 N`; merge `7ae77a3` con árbol idéntico a `d60c44f`; BOM `EF BB BF` verificado byte a byte; 0 marcadores de conflicto |

## 2. P1

| ID | Hallazgo | Estado | Corrección / evidencia |
|---|---|---|---|
| P1-1 | Estados, fechas reales, hitos y progreso del motor | **RR** | `engine-contract 1.1.1` (`AP-004 §4.1, §9, §16`); 90 casos de `1.1.0` intactos + 15 de `1.1.1`; oráculo 117/117. Casos sin `reviewedBy` humano |
| P1-2 | Rendimiento real del motor sin demostrar | **AP** | `AP-016`: microbenchmark del motor de producción (1.000/2.000, ≤ 50 ms p95) antes de `AP-022` |
| P1-3 | Limitaciones metodológicas de los benchmarks del Gantt | **AP** | Documentadas en `AP-003 §3.1`; `AP-022`/`AP-023`/`AP-052`: medición E2E real reproducible, `N ≥ 120` frames, 2.000 vínculos con índice espacial |
| P1-4 | Escalada por membresías y `capabilityOverrides` | **RR** | `capabilityOverrides` **eliminado**; `addedBy` en `project_member` y `team_member`; `project_creation` solo en la transacción de alta; transferencia de propiedad solo por el `owner`; break-glass no crea membresía; `EP-12`, `ST-04`, `ST-06`. Implementación y pruebas en `AP-008`/`AP-011b` |
| P1-5 | PostgreSQL, cookie y enum de auditoría | **RV** | `grep` de `16/17`, `postgres:16`, `__Host-sid` → 0 fuera de este registro; PostgreSQL 17, `__Host-asserta_sid`, `ALLOW/DENY/ERROR` en `RF-14`, `05`, `ADR-004`, `ADR-008`, `AP-005-02` |
| P1-6 | Versiones y licencias | **RV** | `pnpm install` + `pnpm audit` → 0 vulnerabilidades; `pnpm peers check` limpio; 388 paquetes sin GPL/AGPL; `minimumReleaseAge` verificado; `ADR-001` rehecho (TypeScript 5.9.3). La instalación real se repite en `AP-007` |
| P1-7 | Revocación de accesos mediante Entra y Graph | **AP** | `ADR-004 §3`: ventana residual explícita (baja local inmediata; Entra ≤ 15 min; tope 30 min/8 h); implementación y `ST-03`/`ST-07` con simulador en `AP-009`. Pendientes `P-09/32/33/37` |
| P1-8 | Exposición de información económica mediante auditoría | **RR** | El `diff` de `audit_event` no almacena valores económicos (solo campo y `economic=true`); `05`, `ADR-008`, `AP-005-02`, `ST-13`, criterio de `AP-012` |
| P1-9 | Pruebas del piloto sobre funcionalidades inexistentes | **RR** | `AP-057` limitado a las `ST` aplicables al piloto; el resto pasa a `AP-051` (`06-BACKLOG`, `backlog.csv`) |
| P1-10 | Divergencias entre mockups y especificación | **BL** | Pendiente de cotejo detallado de `AP-002b` contra `01-PRD`/`02-REQUISITOS`; se resuelve antes de `AP-015a` (ver §4 tras la auditoría independiente) |

## 3. P2

| ID | Hallazgo | Estado | Corrección / evidencia |
|---|---|---|---|
| P2-1 | Recuentos inconsistentes | **RR** | Recuentos de casos dorados (`90 + 15`), códigos de validación (25) y tests (117) actualizados; resto en cotejo del auditor |
| P2-2 | Enlaces absolutos locales | **RV** | `grep "file:///"` → 0 (fuera de este registro); comprobador de enlaces relativos: 0 rotos |
| P2-3 | Cabeceras desactualizadas | **RR** | `README`, `docs/f0/README`, `AGENTS.md` (v1.2), `AP-004` actualizados; resto en cotejo del auditor |
| P2-4 | Independencia limitada del oráculo | **AP** | `AP-016`: segunda implementación/oráculo independiente y revisión humana de los casos |
| P2-5 | Pruebas matemáticas sobre grafos pequeños | **AP** | `AP-016`: propiedades `fast-check` sobre grafos hasta 1.000 nodos |
| P2-6 | Reproducibilidad del benchmark | **AP** | `AP-016`, `AP-023`, `AP-052`: semilla fija, calentamiento, `N` mínimo, hardware y versiones registrados, script versionado |
| P2-7 | Commits accidentales sobre `main` | **AP** | El historial no se reescribe. Mitigación: protección de rama en `main`/`integration/*` (IT/propietario del repositorio) y PR obligatorio; registrado en `PROJECT-STATUS` |
| P2-8 | Ramas históricas pendientes de limpieza | **RR** | 5 ramas locales ya integradas eliminadas con `git branch -d`; `feat/AP-005-threat-model` y las ramas remotas se conservan hasta revisión humana |
| P2-9 | Precisión de `ST-03` y `ST-17` | **RR** | Reescritos en `AP-005-05` con comprobaciones concretas |
| P2-10 | Constraints de preferencias y pruebas de migraciones | **RR** | Plan de `AP-008`: enums y catálogos cerrados, upgrade con datos, expand-contract. Implementación en `AP-008` |
| P2-11 | Discrepancias entre informes y archivos reales | **RR** | Este registro sustituye al anterior (que usaba IDs propios `AUD-xx`); las cifras se recalculan desde los archivos |

## 4. Riesgos y limitaciones adicionales registrados

| ID | Riesgo | Ticket | Condición |
|---|---|---|---|
| R-A | `eslint 9.39.5` figura *deprecated*; `eslint 10` incompatible con `eslint-config-next 16.4.6` | `AP-007` | No bloquea; revisar al admitir `eslint 10` |
| R-B | Digest de `postgres:17.11-alpine3.24` sin resolver (imagen no descargada) | `AP-007` | Criterio de cierre de `AP-007` |
| R-C | `pnpm sbom`/`licenses` probados con `pnpm 12.6.0`, no `12.21.0` | `AP-007` | Verificar al fijar `packageManager` |
| R-D | `@axe-core/playwright` (`MPL-2.0`) fuera de `AP-007` | `AP-015a` | Alta con registro de licencia |
| R-E | `@img/sharp-win32-x64` resuelve a `0.35.6` | `AP-007` | `license:check` y `THIRD_PARTY_NOTICES.md` |
| R-F | `P-01`/`P-02` sin designar | `AP-001`, `AP-035` | No bloquea el andamiaje técnico |
