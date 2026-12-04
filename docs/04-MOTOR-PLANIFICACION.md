# Motor de planificación — especificación consolidada v1.1 (`engine-contract 1.1.1`)

Versión 1.1 | Fecha: 2026-11-27 (rev. 2026-11-30) | Contrato normativo detallado y casos dorados (90 de `1.1.0` + 15 de `1.1.1`): [docs/f0/AP-004-contrato-motor.md](f0/AP-004-contrato-motor.md) · `ADR-003` · Historial v1.0 en commit `0de3056`

## 1. Principios y semántica temporal
- **Función pura e isomórfica (`D-09`):** `schedule(ProjectInput) → Snapshot | ValidationError[]`. Prohibido depender de reloj, entorno, red, BD, Node, DOM o `Temporal` (ausente en Safari). Trabaja con cadenas ISO `YYYY-MM-DD` y enteros (día-época, índice de frontera laborable). «Hoy» entra como dato (`today`, derivado en API con `todayIn(instanteUTC, zonaIANA)`).
- **Granularidad:** día laborable entero para planificación (`s`, `f = s + d` exclusivos); minutos enteros para esfuerzo y capacidad; dinero `DECIMAL` exacto en EUR.
- **Fronteras y conversión (`B` / `Bend`):** `B(x)` = primer día laborable ≥ `x`; `Bend(x)` = primer día laborable > `x` (normaliza hechos registrados en fines de semana/festivos). Tareas normales muestran fin inclusivo `dateOf(f − 1)`; hitos (`d = 0`) usan **convención A aprobada (`P-14`)**: `s = f` en el siguiente día laborable (`dateOf(s)`).
- **Calendarios inmutables (`D-14`, `CH-04`):** se elimina `calendar_version.validFrom`. Cada versión es una instantánea completa (`weekdayMinutes[7]`, `exceptions[]`, `timezone`). Cambiar la versión de un proyecto es una operación de plan con preview de impacto y commit. Rechaza calendarios sin días laborables (`CALENDAR_NO_WORKING_DAYS`), `startDate` no laborable al editar (`PROJECT_START_NON_WORKING`; normalizado con aviso en importación) y horizontes > 10 años (`HORIZON_EXCEEDED`).

## 2. Entradas y clases de programación (`D-08`, `P-24`)
Se elimina `requestedStart` (el inicio deseado en modo `auto` se expresa como `notBefore`). `TaskInput`: `id, parentId?, kind (task|milestone|group), durationDays?, scheduleMode (auto|manual), fixedStart?, notBefore?, deadline?, status, progress, actualStart?, actualFinish?, remainingDurationDays?, remainingAsOf?, estimatedEffortMinutes?`.

| Clase (derivada) | Condición | Inicio `s` | Fin `f` (exclusivo) |
|---|---|---|---|
| `FACT_DONE` | `status = completada` | `B(actualStart)` | `Bend(actualFinish)` (hito: `s = f = B(actualFinish)`) |
| `FACT_RUNNING` | `actualStart` presente y no completada | `B(actualStart)` | Sin restante: `max(s + d, cotasFin)`; con restante (`P-24`): `max(B(remainingAsOf) + remaining, cotasFin)` |
| `MANUAL` | Sin hechos y `scheduleMode = manual` | `B(fixedStart)` | `s + d` |
| `AUTO` | Resto | `max(0, B(notBefore), cotasInicio)` | `s + d` |

## 3. Ecuaciones, pase hacia delante y conflictos (`D-08`)
Para arista `A → B` con lag laboral `L` y duración `d_B`:
- **Cotas de inicio (`AUTO`):** FS `f_A + L` · SS `s_A + L` · FF `f_A + L − d_B` · SF `s_A + L − d_B`.
- **Cotas de fin (`FACT_RUNNING`):** FF `f_A + L` · SF `s_A + L` (FS/SS no mueven el inicio real ya ocurrido).
- **Algoritmo normativo:** validación completa previa (25 códigos `ValidationError`, [AP-004 §8](f0/AP-004-contrato-motor.md#8-validación-códigos-validationerror)), orden topológico de Kahn sobre hojas e hitos con desempate estable por `id` (`O(V+E)` + índice de calendario `O(1)`). **Todo ciclo (WBS o dependencias, incluso pasando por manuales) y todo vínculo sobre grupos se rechaza siempre.**
- **Conflictos:** si `B ∈ {MANUAL, FACT_*}` y alguna arista entrante incumple su inecuación, `B` conserva sus fechas y la arista se registra en `conflicts` (`{dependencyId, successorId, kind: MANUAL|FACT, requiredIdx, actualIdx, deficitDays, requiredDate, actualDate}`). El commit exige `acknowledgedConflicts ⊇ newConflicts`; si faltan, devuelve `422 CONFLICTS_NOT_ACKNOWLEDGED`.
- **Rollup de grupos:** fechas = `min/max` sobre hojas descendientes (hitos incluidos); progreso ponderado directamente sobre hojas descendientes (sin promediar subgrupos) usando `estimatedEffortMinutes` si todas las tareas hoja lo tienen > 0, o `durationDays` en caso contrario (sin mezclar pesos; hitos excluidos; si solo hay hitos: completados/total; redondeo `half-up`).

## 4. CPM v1.1 y holgura total
- `T = max f` de las hojas no `FACT_DONE` (o de todas si todas están completadas).
- Pase hacia atrás en orden topológico inverso sobre `AUTO`, `MANUAL` y `FACT_RUNNING`; **`FACT_DONE` queda excluida** (`totalFloat = null`, `critical = false`) y las aristas hacia `FACT_DONE` no propagan hacia atrás.
- Las aristas hacia `MANUAL` propagan desde su `s` fijo, pudiendo generar holgura negativa real (`criticalReason = ancladaManual`). Sin anclas manuales, la holgura es siempre ≥ 0 (`PR-09`). `critical ⇔ totalFloat ≤ 0` (`criticalReason ∈ {cadenaFin, ancladaManual}`). Los plazos (`deadline`) generan aviso `DEADLINE_EXCEEDED`, no holgura.

## 5. Baselines, distribución y costes
- **Baselines (`BASE-01..03`):** snapshots inmutables con `engineVersion` y `calendarVersionId`; comparación por `id` (`added`, `removed`, `changed`, `unchanged`) con deltas en días laborables del calendario actual y aviso `CALENDAR_CHANGED` si difiere la versión.
- **Distribución (`DIST-01..06`, `P-12`):** modo «esfuerzo total» repartido por mayor resto en aritmética entera (empate por fecha temprana) sobre días laborables del proyecto ∩ capacidad > 0 del recurso; sin capacidad avisa `UNDISTRIBUTED` sin perder esfuerzo; nunca altera `estimatedEffortMinutes`.
- **Costes (`COST-01..08`, `E-20`):** `round_half_up(minutes × rate / 60, 2)` por entrada en aritmética exacta (tarifa `DECIMAL(14,4)` congelada al aprobar); sin tarifa marca `INCOMPLETE` (nunca `0,00 €` ficticio).

## 6. Verificación normativa (`AP-004`)
- **90 casos dorados de `1.1.0` (sin cambios) + 15 de `1.1.1`** en `docs/f0/fixtures/engine/{base,c3,cal,cal-plan,cost,cpm,dep,dist,val,wbs,v111}.json` con esquema `schema.json` (117/117 tests pasando en `poc/engine-oracle/`). `1.1.1` aclara estados, fechas reales mostradas, hitos y progreso ([AP-004 §4.1, §9 y §16](f0/AP-004-contrato-motor.md)).
- **13 propiedades obligatorias (`PR-01..PR-12`, con `PR-07` dividida en `PR-07a/b`):** verificadas con `fast-check` en `AP-016..027` y `PR-12` (isomorfía byte a byte Node vs Chromium headless, `AT-23`).
- **Snapshot:** incluye `projectFinishIdx`, `tasks`, `conflicts`, `warnings`, `newConflicts?`, `engineVersion` e `inputHash` (SHA-256 de JSON canónico).


Implementación AP-018 (2026-12-03): validateProjectInput valida24 reglas previas y obtiene orden Kahn sin resultados parciales. Catálogo25 y validatePlanHorizon separados: HORIZON_EXCEEDED se evaluará sobre posiciones del scheduling AP-019. [Evidencia y límites](f0/AP-018-entrega.md).30 casos dorados de error activados,72 fixtures de fases posteriores siguen omitidos; no se declara completo schedule/rollup/CPM/hash.


Base AP-019 (2026-12-03): scheduleForward calcula hojas/hitos, conflictos/avisos y huella SHA256 canónica, fase forward sin rollup/CPM. [Evidencia](f0/AP-019-entrega.md):19 golden completos antes omitidos y28 proyecciones forward explícitas;53 casos futuros siguen omitidos. AP-020 añade grupos y se repite benchmark integrado antes de AP-022; AP-027 añade CPM. AP-019 no se cierra por medir únicamente esta fase.

AP-020 (2026-12-04): schedulePlan compone forward con rollup iterativo de grupos y progreso exacto sobre hojas, fase rollup sin CPM. [Evidencia](f0/AP-020-entrega.md):701 pruebas/45 casos futuros omitidos,4 Node/Chromium,100% ramas focalizadas. Gate integrado AP-019 local p95=33.4762ms; variabilidad/fallos anteriores registrados, CI pendiente. API/persistencia AP-021 y CPM AP-027 conservan su alcance.
