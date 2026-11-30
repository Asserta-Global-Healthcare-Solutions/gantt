# ADR-003 · Motor de planificación temporal puro, determinista e isomórfico

| Campo | Valor |
|---|---|
| Estado | **Aprobado técnicamente (`AP-004` cerrado el 2026-11-25) — detalles funcionales P-04 / P-23 pendientes de Producto/RRHH** |
| Fecha | 2026-11-27 (rev. 2026-11-30) |
| Responsable | Arquitectura / Responsable técnico (calendarios reales: Operaciones/RRHH `P-04`; diálogo Kanban: Producto `P-23`) |
| Requisitos | `RF-04`, `RF-05`, `RF-07`, `RF-08`, `RF-09`, `RF-10`, `RF-15`, `RF-16`, `RNF-06`, `RNF-10`, `RNF-11` |
| Tickets | `AP-004`, `AP-016`, `AP-017`, `AP-018`, `AP-019`, `AP-020`, `AP-021`, `AP-027`, `AP-028` |

## 1. Contexto
El motor de planificación es la autoridad de fechas del sistema. La especificación v1.0 presentaba contradicciones críticas (`H-C3`, `H-A1`, `H-A5`, `H-A6`) en conflictos con tareas manuales y hechos reales, ausencia de borrador persistente, calendarios mutables y dependencia de `Temporal` no disponible en Safari.

## 2. Decisión
1. **Contrato normativo vigente:** `engine-contract 1.1.1` ([AP-004-contrato-motor.md](../f0/AP-004-contrato-motor.md)), respaldado por **90 casos dorados** verificados a mano y por oráculo independiente (`poc/engine-oracle/`, 102/102 tests pasando).
2. **Pureza e isomorfía (`D-09`):** `packages/scheduling-engine` es una función pura `schedule(ProjectInput) → Snapshot | ValidationError[]`. No accede a reloj, red, BD, Node, DOM ni `Temporal`. Usa cadenas `YYYY-MM-DD` y días-época/índices enteros (`Intl` solo para `todayIn(instante, zona)`). El cliente ejecuta el mismo paquete solo para vista previa interactiva; el servidor valida permisos, calendario y revisión, recalcula con autoridad en transacción y registra `preview_mismatch` (debe ser 0, `ST-22`).
3. **Semántica de fronteras y calendario inmutable (`D-14`, `P-14`):**
   - Granularidad de día laboral entero; índices de frontera `s`, `f = s + d` exclusivos; conversión `B(x)` y `Bend(x)` para normalizar hechos en días no laborables.
   - Hitos (`d = 0`): convención A aprobada (`P-14`, frontera en el siguiente día laborable).
   - `calendar_version` es una instantánea inmutable (sin `validFrom`); cambiar versión en un proyecto pasa por preview de impacto y commit.
   - Horizonte máximo de 10 años; `startDate` no laborable rechazado al editar y normalizado con aviso al importar.
4. **Clases de programación y política de conflictos (`D-08`, `P-24`):**
   - Cuatro clases derivadas: `FACT_DONE`, `FACT_RUNNING` (con soporte `remainingDurationDays` + `remainingAsOf`, `P-24` aprobada), `MANUAL` y `AUTO`. Se elimina `requestedStart` (sustituido por `notBefore`).
   - Los hechos reales (`actualStart`, `actualFinish`) y tareas manuales nunca se sobrescriben automáticamente. Si una arista hacia `MANUAL` o `FACT_*` se incumple, se registra en `schedule_conflict` y el commit exige reconocimiento explícito (`acknowledgedConflicts` ⊇ `newConflicts`, `422 CONFLICTS_NOT_ACKNOWLEDGED`).
   - Los ciclos (en WBS o en dependencias, sea cual sea el modo) y dependencias sobre grupos se rechazan siempre antes del cálculo.
5. **CPM v1.1 y rollup:**
   - Pase hacia atrás en orden topológico inverso sobre `AUTO`, `MANUAL` y `FACT_RUNNING`; `FACT_DONE` excluida (`totalFloat = null`). Holgura negativa solo por anclas manuales (`criticalReason ∈ {cadenaFin, ancladaManual}`).
   - Rollup de grupos calculado sobre hojas descendientes directamente (sin promediar subgrupos): peso por `estimatedEffortMinutes` si todas las tareas hoja lo tienen > 0; si no, por `durationDays` sin mezclar pesos; hitos excluidos del peso.
6. **Sin borrador persistente (`D-13`):** cada cambio relevante ejecuta `POST /plan/preview` → diálogo de impacto → `POST /plan/commit` con `expectedRevision` e idempotencia (`409` en conflicto de revisión). Deshacer se modela como nueva operación inversa con preview y commit (nunca reescribe historial).

## 3. Pendientes externos (no bloquean F1)
- **`P-04` (Operaciones / RRHH):** festivos y jornadas reales por sede/equipo (bloquea `AP-017` con datos reales, no el motor genérico `AP-016`).
- **`P-23` (Producto):** ratificación funcional del diálogo de impacto en Kanban cuando un cambio de estado registra hechos que desplazan sucesoras (bloquea `AP-025`).

## 4. Pruebas obligatorias
- 90 casos dorados de `1.1.0` + 15 de `1.1.1` en `docs/f0/fixtures/engine/*.json` + propiedades `PR-01..PR-11` (`fast-check`) + `PR-12` (isomorfía byte a byte Node vs Chromium headless, `AT-23`). Cobertura de ramas objetivo ≥ 90% en `packages/scheduling-engine`.
