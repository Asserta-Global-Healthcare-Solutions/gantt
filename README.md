# Asserta Projects â€” EspecificaciÃ³n consolidada v1.1

Fecha: 2026-11-27 (rev. 2026-11-30). Repositorio corporativo: `https://github.com/Asserta-Global-Healthcare-Solutions/gantt`.
Estado: **F1 en curso. AP-007..AP-011a y AP-016 integrados por revisi?n humana; AP-012 entregado t?cnicamente en su rama, pendiente PR/CI y revisi?n humana.** Recuperaci?n y evidencia real en [PROJECT-STATUS](docs/PROJECT-STATUS.md); [entrega AP-012](docs/f0/AP-012-entrega.md). Sin despliegue; siguiente AP-013 y partes no bloqueadas AP-011b. Decisiones corporativas pendientes conservadas.

Historial: la lÃ­nea base original v1.0 se conserva Ã­ntegra en el historial de Git (commit `0de3056`) junto con su fe de erratas y trazabilidad de cambios en `docs/f0/`. No contiene cÃ³digo de aplicaciÃ³n ni credenciales.

## Fuente de verdad y orden de lectura (v1.1)
1. `docs/01-PRD.md`: objetivos, alcance v1.1, usuarios, flujos, reglas funcionales y UX (C Â· Asserta).
2. `docs/02-REQUISITOS.md`: requisitos funcionales (`RF-01..RF-34`) y no funcionales (`RNF-01..RNF-14`) verificables.
3. `docs/03-ARQUITECTURA.md`: stack fijado (Next.js 16 + React 19 + PostgreSQL + Drizzle), renderizador propio (`ADR-002`), API `/api/v1`, identidad e integraciones.
4. `docs/04-MOTOR-PLANIFICACION.md`: especificaciÃ³n normativa v1.1 (`engine-contract 1.1.1`, respaldada por 90 casos dorados de `1.1.0` + 15 de `1.1.1` en `docs/f0/fixtures/engine/`).
5. `docs/05-MODELO-DATOS.md`: esquema lÃ³gico v1.1, invariantes, preferencias `RF-34` y matriz de autorizaciÃ³n deny-by-default con alcance.
6. `docs/06-BACKLOG.md` y `docs/backlog.csv`: 59 tickets (+ desgloses `011a/b`, `015a/b`), dependencias sin cruces `P0 â†’ P1`, prioridades y criterios de aceptaciÃ³n.
7. `docs/07-TESTING-RELEASE.md`: capas de pruebas, `PR-01..12`, `AT-01..24`, `ST-01..23`, gates de piloto y release v1.
8. `docs/adr/0000-DECISIONES-PENDIENTES.md` y `docs/adr/0001..0010-*.md`: los 10 ADR consolidados con decisiones tÃ©cnicas y bloqueos externos por fase.
9. `docs/f0/`: evidencias de F0 (sistema de diseÃ±o C, 17 pantallas `AP-002b`, PoC Gantt `AP-003`, contrato/fixtures `AP-004`, seguridad/ENS `AP-005`, planes `AP-007`/`AP-008`, decisiones pendientes `P-01..P-38` y matriz de trazabilidad).
10. `AGENTS.md`: reglas operativas y restricciones no negociables para agentes e ingenierÃ­a.
11. `docs/08-FUENTES.md`: referencias oficiales verificadas y lÃ­mites.

## Convenciones
- **F0â€“F6:** fases de ejecuciÃ³n; **P0:** imprescindible para piloto; **P1:** imprescindible para v1 completa; **P2:** fuera de esta versiÃ³n.
- **RF / RNF:** requisito funcional / no funcional; **AP-xxx:** ticket; **ADR-xxx:** registro de decisiÃ³n de arquitectura; **P-xx:** decisiÃ³n pendiente; **AT-xx / ST-xx / PR-xx:** pruebas de aceptaciÃ³n, seguridad y propiedades del motor.
- Las hipÃ³tesis de diseÃ±o organizativas (categorÃ­a ENS MEDIA, exclusiÃ³n de datos clÃ­nicos, RPO â‰¤ 4 h / RTO â‰¤ 8 h, parÃ¡metros de sesiÃ³n/Graph, hosting UE, canales Teams, Jira Cloud y reglas de costes) permanecen como **pendientes de ratificaciÃ³n corporativa**; ningÃºn documento da por obtenida una aprobaciÃ³n de DirecciÃ³n, IT, Seguridad, DPD o Finanzas.
