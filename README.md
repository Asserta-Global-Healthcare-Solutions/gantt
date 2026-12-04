# Asserta Projects — Especificación consolidada v1.1

Fecha: 2026-11-27 (rev. 2026-11-30). Repositorio corporativo: `https://github.com/Asserta-Global-Healthcare-Solutions/gantt`.
Estado: **F1 en curso. AP-007..AP-011a, AP-012, AP-013 y AP-016 integrados externamente; base AP-014.1 fusionada externamente; AP-018 fusionado externamente y base AP-019 forward verificada localmente. AP-014 sigue En curso hasta integrar persistencia con el motor AP-018..021; AP-011b break-glass continúa bloqueado.** Recuperación en [PROJECT-STATUS](docs/PROJECT-STATUS.md) y [entrega parcial AP-014.1](docs/f0/AP-014-entrega.md). P-27/P-28 resueltas por instrucciones expresas del usuario; demás decisiones pendientes conservadas. Sin despliegue; AP-020 rollup y gate integrado AP-019 verificados localmente, CI8aff831 verde y PR19 pendiente de revisión humana. Siguiente AP-017/AP-021.
Estado: **F1/F2 en curso. AP-007..AP-011a, AP-012, AP-013, AP-016 y AP-018..020 integrados externamente. AP-021 preview/commit y persistencia AP-014 verificados localmente, en publicación para revisión. AP-011b break-glass continúa bloqueado.** Recuperación en [PROJECT-STATUS](docs/PROJECT-STATUS.md) y [entrega AP-021](docs/f0/AP-021-entrega.md). P-27/P-28 resueltas por instrucciones expresas del usuario; demás decisiones pendientes conservadas. AP-017 sigue abierto para editor visual; cambio de calendario con impacto conectado en AP-021. Siguiente AP-015a shell y AP-022/AP-024. Sin despliegue; no se espera ni sigue CI por instrucción expresa.
Historial: la línea base original v1.0 se conserva íntegra en el historial de Git (commit `0de3056`) junto con su fe de erratas y trazabilidad de cambios en `docs/f0/`. No contiene código de aplicación ni credenciales.

## Fuente de verdad y orden de lectura (v1.1)
1. `docs/01-PRD.md`: objetivos, alcance v1.1, usuarios, flujos, reglas funcionales y UX (C · Asserta).
2. `docs/02-REQUISITOS.md`: requisitos funcionales (`RF-01..RF-34`) y no funcionales (`RNF-01..RNF-14`) verificables.
3. `docs/03-ARQUITECTURA.md`: stack fijado (Next.js 16 + React 19 + PostgreSQL + Drizzle), renderizador propio (`ADR-002`), API `/api/v1`, identidad e integraciones.
4. `docs/04-MOTOR-PLANIFICACION.md`: especificación normativa v1.1 (`engine-contract 1.1.1`, respaldada por 90 casos dorados de `1.1.0` + 15 de `1.1.1` en `docs/f0/fixtures/engine/`).
5. `docs/05-MODELO-DATOS.md`: esquema lógico v1.1, invariantes, preferencias `RF-34` y matriz de autorización deny-by-default con alcance.
6. `docs/06-BACKLOG.md` y `docs/backlog.csv`: 59 tickets (+ desgloses `011a/b`, `015a/b`), dependencias sin cruces `P0 → P1`, prioridades y criterios de aceptación.
7. `docs/07-TESTING-RELEASE.md`: capas de pruebas, `PR-01..12`, `AT-01..24`, `ST-01..23`, gates de piloto y release v1.
8. `docs/adr/0000-DECISIONES-PENDIENTES.md` y `docs/adr/0001..0010-*.md`: los 10 ADR consolidados con decisiones técnicas y bloqueos externos por fase.
9. `docs/f0/`: evidencias de F0 (sistema de diseño C, 17 pantallas `AP-002b`, PoC Gantt `AP-003`, contrato/fixtures `AP-004`, seguridad/ENS `AP-005`, planes `AP-007`/`AP-008`, decisiones pendientes `P-01..P-38` y matriz de trazabilidad).
10. `AGENTS.md`: reglas operativas y restricciones no negociables para agentes e ingeniería.
11. `docs/08-FUENTES.md`: referencias oficiales verificadas y límites.

## Convenciones
- **F0–F6:** fases de ejecución; **P0:** imprescindible para piloto; **P1:** imprescindible para v1 completa; **P2:** fuera de esta versión.
- **RF / RNF:** requisito funcional / no funcional; **AP-xxx:** ticket; **ADR-xxx:** registro de decisión de arquitectura; **P-xx:** decisión pendiente; **AT-xx / ST-xx / PR-xx:** pruebas de aceptación, seguridad y propiedades del motor.
- Las hipótesis de diseño organizativas (categoría ENS MEDIA, exclusión de datos clínicos, RPO ≤ 4 h / RTO ≤ 8 h, parámetros de sesión/Graph, hosting UE, canales Teams, Jira Cloud y reglas de costes) permanecen como **pendientes de ratificación corporativa**; ningún documento da por obtenida una aprobación de Dirección, IT, Seguridad, DPD o Finanzas.
