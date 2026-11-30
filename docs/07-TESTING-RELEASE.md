# Estrategia de testing, fases y release (v1.1 consolidada)

Versión 1.1 | Fecha: 2026-11-27 (rev. 2026-11-30) | Historial v1.0 en commit `0de3056` · Casos de seguridad `ST-01..23` en [AP-005-05-riesgos-pruebas.md](f0/AP-005-05-riesgos-pruebas.md)

## 1. Plan de fases y gates
Las estimaciones de semanas se revisan tras el cierre de F0 (`D-18`, teniendo en cuenta la construcción del renderizador propio aprobado en `ADR-002`); la calidad, seguridad y mantenibilidad nunca se recortan por un plazo. Piloto core en F3 con gates propios de seguridad (`AP-057`) y continuidad (`AP-058`); release v1 solo al cerrar F6.

| Fase | Gate de salida | Evidencia mínima |
|---|---|---|
| **F0** | Aprobación del Gate F0 técnico según el criterio único de [AP-006-acta-gate-f0.md](f0/AP-006-acta-gate-f0.md): UX C · Asserta (`AP-002a`; cierre visual de `AP-002b` aplazado a `AP-015a`), contrato motor `1.1.1` (`AP-004`), PoC Gantt + `ADR-002`, `ADR-001..010` y base de seguridad (`AP-005`) | Acta Gate F0, 90 fixtures v1.1.0 + casos v1.1.1, benchmarks producción, galería 17 pantallas, 10 ADR y bloqueos registrados |
| **F1** | Monorepo CI, PostgreSQL/Drizzle, OIDC Entra + sesiones revocables, autorización deny-by-default, auditoría, CRUD y shell C operativos | CI verde (`lint`, `typecheck`, SCA, SBOM, `license:check`, secret scan), `ST-01..06/08/11/13/23` |
| **F2** | Motor isomórfico (`PR-01..12`), renderizador propio virtualizado (`ADR-002`), tabla, Kanban, SSE/polling y CSV básico coherentes; CPM/baselines implementados y probados (`P-16`) | 105 fixtures en Node y Chromium (`AT-23`), rendimiento E2E (`≤ 50 ms` motor cliente, `≤ 100 ms` drag preview, `≥ 45 fps`), E2E |
| **F3 (Piloto)** | Colaboración, cartera, `AP-057` (seguridad piloto), `AP-058` (entorno UE + backup/restore ensayado) y `AP-035` (UAT piloto) aprobados | Informe `AP-057` (0 altos/críticos), acta de restauración `ST-21`, UAT sintético + smoke tenant |
| **F4** | Capacidad, horas y costes conciliados con fixtures de negocio (`DIST-01..06`, `COST-01..08`) | Pruebas decimal exacto, coste incompleto, privacidad proyectos restringidos y `ST-09/10` |
| **F5** | Import/export (incl. PDF/PNG local) y conectores Teams (tenant) y Jira (lectura) validados en sandbox | Pruebas `ST-14..17`, fallos `429/401/5xx`, DLQ y PDFs visuales |
| **F6 (Release v1)** | Todos los `RF-01..34` y `RNF-01..14` trazados; `AP-051..055` aprobados | Informe QA, Safari/Firefox (`P-30`), NVDA/VoiceOver (`P-31`), RPO ≤ 4 h / RTO ≤ 8 h medidos, runbooks y firma sponsor |

## 2. Capas de pruebas
- **Unitarias (`vitest`):** motor puro (`calendar`, `graph`, `schedule`, `cpm`, `baseline`, `distribution`, `cost`), validación Zod, dominio y evaluador de autorización. Objetivo ≥ 90% de ramas en `packages/scheduling-engine`; 100% de los 90 casos dorados de `AP-004`.
- **Property-based (`fast-check`):** propiedades **`PR-01..PR-12`** (13 identificadores con `PR-07a/b`, `AP-004 §11`; `PR-12` isomorfía) sobre grafos aleatorios y comparación de CPM frente al oráculo semántico; **`PR-12`** ejecutando la suite dorada en **Node y Chromium headless** (`AT-23`).
- **Arquitectura:** tests automatizados impidiendo imports inversos y prohibiendo que `packages/scheduling-engine` importe Node, DOM, ORM, `Temporal` o mutaciones por Server Actions (`CH-10`).
- **Integración PostgreSQL real:** FKs compuestas, `CHECK` sin autoasignación, exclusion constraints de tarifas, migraciones desde vacío y upgrade, rollback sin evento de auditoría (`ST-13`), permisos fila/campo, concurrencia `409`, idempotencia, dedupe `pg-boss` y `user_preference`/`user_view_preference`.
- **E2E y visuales (`playwright` + `axe-core`):** flujos por roles sobre datos sintéticos; capturas 1280/1440/1920 y móvil 390 en claro y oscuro; `0` violaciones `axe-core` serias/críticas; prueba manual NVDA/VoiceOver (`P-31`) y matriz Safari/Firefox (`P-30`).
- **Seguridad (`ST-01..ST-23`, OWASP ASVS 5.0.0 L2):** pruebas negativas de OIDC, sesiones, IDOR `404`, autoasignación, break-glass, campos económicos, XSS, CSRF, SSRF, ZIP bomb/macros, CSV injection, cabeceras CSP/HSTS, `preview_mismatch`, aislamiento `RF-34`, SCA, SBOM, `license:check` y secret scanning. DAST solo en staging autorizado.
- **Carga y rendimiento E2E (`RNF-03`, `ADR-002`):** benchmark reproducible sobre build de producción (calentamiento + `N ≥ 10` cargas y `N ≥ 120` frames de scroll) midiendo motor cliente (≤ 50 ms p95), drag preview E2E (≤ 100 ms p95), `/plan/preview` servidor (≤ 2 s p95), primera vista Gantt (≤ 3 s p95), scroll con 2.000 vínculos (≥ 45 fps) y lectura API (≤ 500 ms p95).
- **Resiliencia y recuperación:** caída de worker, BD temporal, `429`/`Retry-After`, indisponibilidad de Microsoft Graph (`P-37`), rotación/pérdida de token Jira, import corrupto, sesión caducada y ensayo completo de backup/restore (`ST-21`).

## 3. Matriz mínima de aceptación (`AT-01` a `AT-24`)
| Test | Requisitos | Dado / cuando / entonces |
|---|---|---|
| AT-01 | RF-01, 02, 13 | Tenant ajeno/no asignado denegado; miembro activo accede solo a su proyecto; baja local invalida siguiente petición y revocación masiva cierra sesiones |
| AT-02 | RF-03, 04, 05 | Proyecto 3 niveles, hoja/hito; editar/mover conserva IDs y resumen; archivar bloquea cambios |
| AT-03 | RF-06, 07, 08, 09, 10 | A termina antes de festivo y B FS; resize A muestra preview con desplazamiento, cancelar no modifica, confirmar respeta festivo |
| AT-04 *(mod. v1.1)* | RF-08, 10 | Añadir ciclo devuelve `422` sin cambios ni evento; retrasar predecesora de manual sin reconocer conflicto devuelve `422`; con reconocimiento persiste conflicto visible, auditado y manual intacta |
| AT-05 | RF-11, 12, 31 | Cambiar estado en Kanban sin impacto refleja mismo dato en Tabla/Inicio/Gantt con fechas intactas; con hechos que desplazan sucesoras exige confirmación por preview (`P-23`) |
| AT-06 | RNF-06, RF-14 | Dos gestores editan rev 42: primero éxito, segundo `409`; evento único y diff correcto |
| AT-07 | RF-15, 16 | Red A-B-H y A-C-H: holgura C=2; congelar baseline, retrasar B: snapshot original y delta visibles |
| AT-08 | RF-17, 18, 19 | Asignar 6 h + 4 h a recurso 8 h: carga 10 h y alerta sin mover fechas; proyecto restringido no revela nombre al gestor de recursos |
| AT-09 | RF-20, 21 | 90 min a 40 €/h = 60,00 €; aprobar y cambiar tarifa: coste histórico sigue 60,00 €; sin tarifa, estado «coste incompleto» |
| AT-10 | RF-22, 23, 24 | Import con ciclo/vínculo a grupo: errores por fila y 0 escrituras; corregir y confirmar; export neutraliza fórmulas y omite costes sin permiso |
| AT-11 | RF-25, 26 | Mención autorizada produce una notificación lógica; acceso revocado no revela contenido |
| AT-12 | RF-27 | Instanciar plantilla dos veces crea IDs distintos sin miembros, grants, horas, costes ni secretos |
| AT-13 | RF-28, 30, RNF-14 | Canal aprobado, envío prueba; `429`/timeout reintenta con DLQ visible; guardado del plan intacto |
| AT-14 | RF-29, 30, RNF-14 | Vincular issue autorizado (`linkOnly` / `metadata` con audiencia), refresco sincroniza estado externo sin mutar plan; pérdida de acceso purga caché |
| AT-15 | RF-13, RNF-01, 02 | Usuario sin acceso pide UUID de proyecto, tarea, historial, export, job o SSE: `404` sin contenido ni coste |
| AT-16 | RNF-03, 07, 08 | Dataset 1.000/2.000: latencia p50/p95 y FPS medidos cumplen SLOs; teclado opera Gantt sin drag; navegadores aprobados |
| AT-17 | RNF-04, 05, 09, 13 | Backup y restore en entorno aislado verificando conteos, constraints, revisiones e `inputHash`; RPO/RTO medidos (`ST-21`) |
| AT-18 | RNF-10, 11, 12 | PR pasa CI, SCA, SBOM, `license:check` y secret scan; migración/rollback ensayados; trazabilidad completa |
| **AT-19** | RF-05, 10 | Tarea completada y tarea en curso con `remaining` conservan sus hechos tras replanificar predecesora; conflicto `FACT` visible |
| **AT-20** | RF-33, 13, 14 | Historial de tarea/proyecto muestra diff; sin `financial.read` oculta costes; usuario revocado recibe `404` |
| **AT-21** | RF-13, 14, 32 | `platform.admin` no puede concederse acceso a proyecto restringido (`CHECK` + servicio); break-glass aprobado por tercero caduca y se audita |
| **AT-22** | RF-05, 19 | Crear asignaciones no altera `estimatedEffortMinutes`; estimado, planificado y real cuadran por separado |
| **AT-23** | RNF-10, RF-07 | Suite dorada de 105 casos (90 de `1.1.0` + 15 de `1.1.1`) da resultados idénticos byte a byte en Node y Chromium headless (`PR-12`, `preview_mismatch = 0`) |
| **AT-24** | RF-34, RNF-01 | Preferencias globales y por proyecto/vista (zoom, columnas/orden) se sincronizan entre dispositivos, se adaptan a 1920/1280/390 px sin sobrescribirse y se restablecen; campos/columnas arbitrarias → `400`; proyecto sin acceso → `404`; aislamiento total ni `platform.admin` (`ST-23`) |

## 4. Release y operación
SemVer, migraciones expand-contract, release candidate en staging y smoke. Go/no-go humano obligatorio; ninguna excepción de seguridad se oculta. **La puesta en producción con controles implementados no implica declaración de cumplimiento ni certificación ENS.**
