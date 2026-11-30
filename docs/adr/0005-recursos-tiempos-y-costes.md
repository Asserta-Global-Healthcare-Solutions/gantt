# ADR-005 · Responsables, recursos, tiempos y costes

| Campo | Valor |
|---|---|
| Estado | **Aprobado técnicamente (ingeniería) — decisiones de negocio y finanzas pendientes (`P-10`, `P-11`, `P-12`)** |
| Fecha | 2026-11-27 (rev. 2026-11-30) |
| Responsable | Arquitectura / Producto (reglas económicas: Finanzas `P-10`/`P-11`; modo asignación: Recursos/Producto `P-12`) |
| Requisitos | `RF-04`, `RF-05`, `RF-18`, `RF-19`, `RF-20`, `RF-21`, `RNF-11` |
| Tickets | `AP-014`, `AP-036`, `AP-037`, `AP-038`, `AP-039`, `AP-040`, `AP-041` |

## 1. Contexto
La v1.0 mezclaba asignación de esfuerzo con responsabilidad sobre la tarea (`H-C1`) y permitía sobrescribir el esfuerzo estimado al crear asignaciones (`H-A4`). Además, el tratamiento financiero requiere precisión exacta sin coma flotante y separación estricta de permisos (`financial.read`/`financial.write`).

## 2. Decisión
1. **Separación de roles y tres esfuerzos con fuente única de verdad (`D-06`, `D-12`, `CH-05`):**
   - **Responsable principal:** `task.responsibleUserId` (miembro activo del proyecto; válido en hojas, hitos y grupos; no implica asignación de esfuerzo).
   - **Colaboradores:** `task_collaborator(taskId, userId, projectId)` (reciben notificaciones y filtro en «Mis tareas»; no implican esfuerzo).
   - **Recursos asignados:** `assignment(taskId, resourceId, totalMinutes)` (solo tareas hoja; humano vinculado a usuario o virtual).
   - **Esfuerzo estimado (`task.estimatedEffortMinutes`):** entrada manual del usuario; **el sistema nunca lo sobrescribe**.
   - **Esfuerzo planificado:** `Σ assignment.totalMinutes` (derivado). Si difiere del estimado se muestra aviso, no error.
   - **Esfuerzo real:** `Σ time_entry.minutes` aprobadas (borradores y enviadas se muestran aparte).
2. **Capacidad, ausencias y distribución (`AP-004 §10`, `P-12`):**
   - Capacidad diaria = `max(0, minutos calendario recurso − ausencia)`. Las ausencias usan catálogo mínimo (`reasonCode`), **nunca motivos médicos o datos de salud** (`DA-08`).
   - Propuesta v1 (`P-12`): solo modo **«esfuerzo total»** distribuido determinísticamente por mayor resto en aritmética entera (empate por fecha más temprana) sobre la intersección de días laborables del proyecto y capacidad > 0 del recurso; la carga diaria fija pasa a P2.
   - La sobrecarga genera alerta visible (y admite excepción justificada), pero **nunca reprograma fechas automáticamente**. La vista transversal de recursos redacta los nombres de proyectos restringidos sin acceso.
3. **Registro de horas y recurso 1:1 automático (`E-19`):**
   - Cada usuario que registra horas o recibe asignación obtiene un `resource` humano 1:1 de forma idempotente (`unique(resource.userId)`).
   - Flujo: `borrador → enviada → aprobada → reabierta` (reapertura exige permiso `time.approve`, motivo y auditoría). Minutos positivos enteros, tope diario propuesto `≤ 1.440 min`, no es fichaje laboral reglamentario ni herramienta de vigilancia individual.
4. **Tarifas congeladas y costes exactos (`E-20`, `AP-004 §10`):**
   - Moneda fija `EUR`, tipos `DECIMAL(14,4)` para tarifas y `DECIMAL(14,2)` para importes; **prohibido `float`**.
   - Rangos de vigencia de tarifa sin solapamiento (exclusion constraint en PostgreSQL). Al aprobar una entrada de horas se congela `rateSnapshot` según `workDate` y se calcula `costSnapshot = round_half_up(minutes × rate / 60, 2)` en aritmética entera/decimal exacta sin redondeos intermedios. Cambiar una tarifa futura nunca altera costes aprobados históricos (`ST-10`).
   - Propuesta (`P-10`, `P-11`): solo tarifa de **coste** por recurso (facturación fuera de v1); horas aprobadas sin tarifa quedan marcadas explícitamente como **`INCOMPLETE` («coste incompleto»)** — nunca se sustituyen por `0,00 €` ficticios.
   - Exposición económica estrictamente condicionada a `financial.read` / `financial.write` en API, tabla, historial `RF-33`, cartera, notificaciones y exportaciones (`ST-09`).

## 3. Pendientes de negocio y finanzas (no bloquean F0–F3)
| Decisión | Responsable | Impacto | Bloquea |
|---|---|---|---|
| `P-10` (tarifa coste vs venta; por recurso vs por rol) | Finanzas | Esquema de `rate` | `AP-040` (F4) |
| `P-11` (horas sin tarifa: excepción «coste incompleto» vs bloqueo) | Finanzas | Regla de aprobación | `AP-040` (F4) |
| `P-12` (solo modo «esfuerzo total» en v1) | Resp. recursos + Producto | UI y servicio asignación | `AP-037` (F4) |

## 4. Pruebas obligatorias
Fixtures `DIST-01..06` y `COST-01..08` (`AP-004`), `AT-08`, `AT-09`, `AT-22`, `ST-09`, `ST-10`.
