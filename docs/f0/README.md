# F0 — Entregables de definición y PoC

Estado: **F0 técnicamente completa (`AP-001` a `AP-006`)** en `integration/f0` (sin modificar `main`, sin push). **Especificación consolidada v1.1** publicada en `docs/01..08`, `docs/backlog.csv`, `docs/adr/0000..0010` y `AGENTS.md` (historial v1.0 preservado en commit `0de3056`). Correcciones de la auditoría aplicadas el 2026-11-30 ([registro](AP-006-registro-auditoria.md)). Pendiente la aprobación humana del **Gate F0 técnico** ([acta](AP-006-acta-gate-f0.md), criterio único de bloqueo) antes de iniciar F1 (`AP-007`); el cierre visual de `AP-002b` se aplaza a `AP-015a`.

Estos documentos recogen los entregables, auditorías, evidencias y planes detallados de la fase F0 que respaldan la especificación consolidada v1.1.

| Nº | Documento | Contenido |
|---|---|---|
| 1 | [AP-001-01-acta-decisiones.md](AP-001-01-acta-decisiones.md) | Decisiones adoptadas por el responsable técnico provisional |
| 2 | [AP-001-02-fe-erratas.md](AP-001-02-fe-erratas.md) | Errores, contradicciones y omisiones del kit v1.0 |
| 3 | [AP-001-03-propuesta-v1.1.md](AP-001-03-propuesta-v1.1.md) | Cambios propuestos por documento, con impacto |
| 4 | [AP-001-04-trazabilidad.md](AP-001-04-trazabilidad.md) | Hallazgo → decisión → RF/RNF → ADR → ticket → aceptación → prueba |
| 5 | [AP-001-05-decisiones-pendientes.md](AP-001-05-decisiones-pendientes.md) | Decisiones abiertas y responsable de validarlas |
| 6 | [AP-001-06-backlog-f0.md](AP-001-06-backlog-f0.md) | Backlog F0 actualizado y deltas sobre F1–F6 |
| 7 | [AP-001-07-plan-ap002a-ap004-ap005.md](AP-001-07-plan-ap002a-ap004-ap005.md) | Plan de ejecución de los siguientes tickets |
| AP-004 | [AP-004-contrato-motor.md](AP-004-contrato-motor.md) | Contrato normativo del motor v1.1 (aprobado) |
| AP-004 | [fixtures/engine/](fixtures/engine/) | 90 casos dorados de `1.1.0` + 15 de `1.1.1` (`v111.json`) con esquema; verificados por `poc/engine-oracle/` (117 tests) |
| AP-002a | [AP-002a-direccion-visual.md](AP-002a-direccion-visual.md) · [sistema de diseño C](AP-002a-sistema-diseno-c.md) · [galería](AP-002a-galeria.html) | **Cerrado (2026-11-26):** C · Asserta referencia visual oficial; tokens, componentes y reglas fijados; A y B conservados solo como evidencia histórica en `poc/ux-ap002a/` |
| AP-002b | [AP-002b-diseno-completo.md](AP-002b-diseno-completo.md) · [galería](AP-002b-galeria.html) | **Entregado (cierre visual humano pendiente):** 17 pantallas y 7 recorridos sobre C · Asserta en `poc/ux-ap002b/`, 57 capturas y 51 cargas `axe-core` (0 errores) |
| AP-003 | [AP-003-poc-gantt.md](AP-003-poc-gantt.md) | **Cerrado (`P-38` aprobado 2026-11-27):** PoC comparativa sobre Next 16.4.6 + React 19.3.1; renderizador propio virtualizado aprobado (`ADR-002`), validación metodológica §3.1 y criterios F2 registrados |
| AP-005 | [AP-005-00-resumen.md](AP-005-00-resumen.md) (+ 01–05) | **Base técnica aceptada (2026-11-27, sujeta a auditoría independiente):** threat model, activos `DA-01..19`, STRIDE, Entra/sesiones, Teams, ENS Anexo II preliminar (sin declarar cumplimiento), ASVS 5.0.0 V1..V17, continuidad y `ST-01..23`; aprobaciones corporativas pendientes |
| AP-006 | [docs/adr/0000..0010](../adr/0000-DECISIONES-PENDIENTES.md) · [AP-006-plan-f1-ap007-ap008.md](AP-006-plan-f1-ap007-ap008.md) | **Entregado (2026-11-27, pendiente Gate F0):** 10 ADR consolidados, especificación v1.1 consolidada en `docs/01..08` + `backlog.csv` + `AGENTS.md`, planes Plan Mode para `AP-007` y `AP-008` |
| Gate F0 | [AP-006-acta-gate-f0.md](AP-006-acta-gate-f0.md) · [AP-006-registro-auditoria.md](AP-006-registro-auditoria.md) | **Propuesta (2026-11-30, sin firmar):** criterio único de bloqueo, decisiones técnicas autorizadas, aplazamientos `P-30`/`P-31`/`AP-002b`, registro de correcciones de la auditoría y plan definitivo de `AP-007` |

## Convenciones
- **H-xx**: hallazgo de auditoría (C = crítico, A = alto, M = medio, B = bajo). **D-xx**: decisión adoptada. **P-xx**: decisión pendiente. **E-xx**: errata. **CH-xx**: cambio v1.1.
- "Aprobado" solo significa aprobado por el responsable técnico provisional en el ámbito de ingeniería. Ninguna aprobación de dirección, seguridad, finanzas o protección de datos se da por obtenida.
- Todos los datos de ejemplo son sintéticos.
