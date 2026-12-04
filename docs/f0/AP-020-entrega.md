# AP-020 — Rollup de grupos y gate integrado AP-019

2026-12-04. RF-04/05/10; RNF-03/10/11. Rama `feat/AP-020-group-rollup`, worktree `C:/repositorios/gantt/wt/ap020`, base main `92ce661` (PR #18 fusionada externamente, verificada por API en esta sesión). [Plan revisado](AP-020-plan.md), ejecución bajo autorización permanente. [PR #19](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/19) abierta, commit de implementación `3b30695`; revisión humana pendiente; CI8aff831 verde (evidencia al final); sin merge ni despliegue por el agente.

## Cambio e invariantes

`schedulePlan(ProjectInput)` compone el forward real con rollup, fase explícita `rollup`. No acepta derivados externos ni produce CPM ficticio. Agregación iterativa de estadísticas por WBS, sin recursión ni listas repetidas de descendientes. Fechas de grupo min/max sobre hojas, incluidos hitos; fechas mostradas se agregan independientemente de las fronteras. Vacíos y subgrupos vacíos dan null; deadline compara fin mostrado. Hojas, conflictos, newConflicts, T y huella permanecen idénticos al forward del mismo input.

Progreso directo sobre hojas: esfuerzo si todas las tareas tienen estimación positiva, duración para todas si falta alguna o es cero. Hitos fuera del peso; solo hitos usa completados/total; FACT_DONE cuenta 100. BigInt mantiene productos/sumas exactos y único half-up final, incluso más allá de MAX_SAFE_INTEGER agregado. No sobrescribe esfuerzo/hechos/entrada. Validación completa antes del rollup, sin salida parcial ante error.

Archivos: engine/rollup/{types,schedule,index}.ts, export del motor; tests unitarios/propiedades/golden/isomorfía y auxiliares; benchmark integrado. El generador forward se extrae sin alterar semilla/topología/huella de 1000 hojas. Sin dependencias ni lockfile, DB, migraciones, endpoints o UI nuevos. Rollback: retirar código/export y script, sin datos que migrar.

## Evidencia y fallos reales

- Baseline de esta sesión: `pnpm test`, exit 0,681 pasadas/53 omitidas. El plan recuperado registraba instalación congelada/typecheck previos; no se atribuyen aquí como comandos repetidos en esta sesión.
- `pnpm test --coverage --coverage.include=packages/scheduling-engine/src/rollup/*.ts --coverage.exclude=**/*.test.ts --coverage.reporter=text --coverage.reporter=json-summary`: exit 0,701 pasadas/45 fixtures futuros omitidos. Rollup:100% ramas55/55, funciones19/19, líneas70/70; cobertura focalizada, no de todo el motor.
- WBS-01..07 y caso de grupo v1.1.1 activos sin modificar fixtures ni reviewedBy. Test de propiedades:200 ejecuciones semilla20261220, oráculo que enumera ancestros/hojas y redondea por cociente/resto; comprueba permutación, inmutabilidad, fechas y conservación del forward. Unitarias:10000 niveles, vacíos anidados, hitos, hechos no laborables, deadline igual/superado, pesos incompletos/cero y redondeo exacto alrededor de MAX_SAFE_INTEGER.
- `pnpm test:isomorphism`: exit 0,4/4 Chromium.185 entradas adicionales de rollup (85 golden schedule y100 corpus), resultados completos por bytes; conserva calendario/validación/forward.
- `pnpm lint`, `pnpm typecheck`, `pnpm build`: exit 0. Después de consolidar el auxiliar de grupos recuperado se repite `pnpm test tests/golden/engine-golden.test.ts`:89 pasadas/45 omitidas, exit0; typecheck final exit0.
- Primer intento de regresión:702 pasadas/1 fallo A3 y45 omitidas porque el test dentro del paquete importaba un auxiliar externo. Corregido moviendo propiedades a tests/properties, sin relajar arquitectura. Primer lint detectó dos imports sin usar al extraer generador; retirados. La consolidación del auxiliar dorado encontró imports/ramas duplicados; corregidos y comprobados con golden/typecheck. Lint final se repitió tras aplicar Prettier al arnés:exit0, typecheck0 y regresión701/45,exit0.
- Integración DB, E2E UI y pruebas negativas de autorización no ejecutadas localmente: no cambian esos componentes. CI mantiene regresión completa. Capturas no aplican.

## Rendimiento reproducible y límites

`pnpm test:performance` incluye calendario, forward anterior e integrado con rollup. Integrado:1000 filas (900 hojas+100 grupos anidados),2000 vínculos, cuatro clases/tipos, pesos mixtos, semilla20261216,20 calentamientos y50 muestras. Incluye validación/calendario/Kahn/forward/horizonte/conflictos/avisos/hash/rollup; excluye API/DB y CPM AP-027. Node24.19.0,V8 13.6.233.17-node.51,Windows10.0.26300,i7-8550U,8cores,15.8GiB. Informes ignorados en test-results/performance; CI artifact engine-benchmarks incluye JSON.

Sin modificar código de producción entre medidas: primera medición concurrente con build p50=45.0073/p95=79.5277ms,max91.0611,exit1; repetición del comando completo p50=33.9669/p95=68.0275ms,max93.7508,exit1. Informes fallidos preservados con sufijos initial-failed/second-failed. Diagnóstico instrumentado --cpu-prof p50=20.5419/p95=29.9060ms,exit0; no se usa como gate final. Ejecución completa final sin perfilador: integrado p50=22.6956/p95=33.4762ms,max107.1036,exit0; forward p50=18.5785/p95=22.3266ms,max58.9896. Umbral50ms intacto. Variabilidad local registrada; no se atribuye causalidad demostrada al build ni estabilidad absoluta.

Huella integrada constante3512ad60d25eac15db46da4aa0c998d3299bd748d7a9890d2a9ccf3e98fe5907,checksum37310. Forward conserva5ee56c6faa9067d38ff396d2613c48475fa9ebabe84fe5e46b0a041761082ecd,checksum38080. Gate integrado AP-019 superado localmente; CI/revisión pendientes. No se afirma SLO navegador/API ni CPM completo.

## Revisión separada y continuidad

Revisión separada del autor, no independiente: contraste con contrato1.1.1§9/ADR-003, pesos por hojas y sin mezcla, redondeo, fechas mostradas, hitos/vacíos, WBS profunda, orden determinista, BigInt, pureza/isomorfía y validación previa. Sin hallazgos bloqueantes de dominio confirmados; aprobación humana pendiente. No cambia permisos ni persistencia. Casos futuros siguen omitidos explícitamente.

AP-020 entregado técnicamente; AP-019 gate integrado verificado localmente. AP-014 continúa abierto hasta persistencia AP-021. Siguiente AP-017 genérico y luego AP-021; AP-027 añadirá CPM y su benchmark. P-04/P-15/P-34/P-35, revisión humana de golden1.1.1 y gates corporativos conservados. Sin declaración ENS.

## CI remota verificada

[CI 47288579775](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/47288579775) sobre `8aff831` completada success en quality/database/supply-chain/e2e, verificada por API. Incluye instalación congelada, lint/typecheck/test/build, PostgreSQL, OIDC/Graph E2E, E2E interfaz/isomorfía/rendimiento, audit/licencias/SBOM y escaneo de secretos. Artifact engine-benchmarks leído: rollup p50=10.672581/p95=15.465769/max=17.419486ms; forward p50=9.333944/p95=10.786342ms; ambas huellas/checksums coinciden con local. La descarga inicial del artifact falló HTTP403; corregido seguimiento de redirección sin reenviar autenticación, lectura posterior exit0. No se inventan conteos de tests remotos no extraídos.

Este commit posterior solo registra evidencia; no se atribuye a él la CI de8aff831. AP-019/AP-020 en revisión humana; sin merge por agente.

PR #19 fusionada externamente en065666e, comprobada por API tras publicar66fb5c7. Sin merge por el agente. Documentación posterior conservada en rama; no se atribuye al merge ni a la CI anterior.
