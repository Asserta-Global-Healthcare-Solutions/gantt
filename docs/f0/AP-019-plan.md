# AP-019 — Pase hacia delante y conflictos: plan revisado

2026-12-03. RF-08/09/10, RF-05 de hechos/progreso; RNF-03/10/11. Base main93c1545 (PR17 fusionada externamente, API verificada). Rama feat/AP-019-forward-scheduling, worktree ap019. Plan contrastado con AGENTS, RF y ADR-001/003; autorización permanente técnica. Sin merge ni despliegue.

## Alcance e invariantes

Implementar scheduleForward(ProjectInput) como fase explícita forward, no fingir Snapshot completo: falta rollup AP-020 y CPM AP-027. Reutiliza validateProjectInput/Kahn y Calendar, conserva hechos/manuales/estimado, calcula cuatro clases y cuatro cotas, lags negativos/positivos, hitos convención A, restante, fechas mostradas, avisos y conflictos exactos. HORIZON_EXCEEDED se evalúa sobre s/f antes de convertir salida; errores sin salida parcial. newConflicts compara tupla dependencyId/kind, nunca solo id. No persistencia ni reconocimiento implícito: AP-021 se encarga del commit422 y schedule_conflict en DB.

Salida serializable de hojas/hitos, projectFinishIdx, conflictos/avisos ordenados, engineVersion/inputHash. Sin campos CPM ficticios ni grupos con fechas inventadas. Entrada canónica con claves ordenadas y listas de tareas/vínculos/excepciones/conflictos previos ordenadas por sus claves, sin ordenar weekdayMinutes; SHA-256 puro propio verificado con vectores y node:crypto solo en tests. No imports externos, crypto de entorno, reloj, Node/DOM o Temporal en el motor; clases compatibles con carga TypeScript nativa Node24.

Índices y operaciones exactos dentro de enteros seguros; error explícito de precondición si no son representables, sin redondear. Conversión civil usa el rango ISO ya definido por Calendar. No normalizar silenciosamente hechos ni mover AUTO por today. Salida de proyecto vacío con frontera0; T excluye FACT_DONE si existe alguna no completada, como §7.1.

## Archivos y alternativas

packages/scheduling-engine/src/forward/{types,hash,schedule,index}.ts y export del motor. Tests unitarios, soporte golden con proyección forward rotulada, propiedades con oráculo de relajación independiente y calendario ingenuo, prueba Node/Chromium, benchmark nativo1000/2000 y script existente de rendimiento. Sin paquetes/lockfile, endpoints, DB ni UI nuevos. No reutilizar el PoC como motor; no implementar CPM o rollup para adelantar fixtures ajenas al alcance.

Casos golden que exigen CPM/grupos mantienen su prueba completa omitida; sus campos forward se contrastan en pruebas de proyección explícitas sin atribuir éxito al caso completo. Activar CAL-07a y casos completos que ya estén cubiertos por esta fase. Benchmark mide pipeline actual validación+calendario+forward+conflictos+hash, no declara completo rollup/CPM; gate del motor completo≤50ms antes de AP-022 se conserva y se repetirá con fases restantes.

## Pruebas y revisión

Baseline frozen install, unitarias y typecheck. Fixtures de fórmulas, hechos en no laborables, manuales previos al inicio, restante y conflictos por tipo. PR-01..08 (PR-07a/b), PR-10/11 con semillas reproducibles, comparación independiente, permutación incluyendo excepciones, hash con node:crypto/vectores y serialización adversa; negativos/immutabilidad/horizonte. Isomorfía Node/Chromium de resultados completos forward. Cobertura focalizada≥90% ramas, lint/typecheck/unitarias/build/native benchmark. Benchmark1000tareas/2000vínculos: calentamiento,≥30 muestras, p50/p95 y hardware/versiones, sin ocultar un resultado>50ms. Revisar separadamente dominio/seguridad/regresión, sin presentarlo como independiente. Documentar fallos/comandos/límites, commit/push/PR/CI; revisión humana de merge pendiente.


Revisión de rendimiento: la primera medición1.000/2.000 dio p95=591.32ms en i7-8550U, sin cumplir50ms. Se amplía el archivo previsto a validation/graph.ts solo para conservar la cola radix en arrays tipados con prefijos estáticos y contadores: evita crear/borrar nodos y objetos de camino por cada activación. No cambia contrato/orden/algoritmo Kahn ni relaja umbral/dataset; los oráculos independientes y la huella deben conservar exactamente resultados. Se repetirá la medición.


Perfil y revisión posterior: el trie de arrays redujo p95 a134.85ms, aún rojo. Perfil Node identificó cola/hash/serialización dominantes. La implementación final usa ranking MSD radix UTF-16 y máscaras ready jerárquicas de32bits (≤7 niveles indexables JS), buffers SHA Int32/Uint8 y serialización nativa de objetos ordenados con fallback léxico para claves numéricas. Mismos oráculos, inputHash/checksum y dataset: p50=24.865ms,p95=31.8724ms. Se amplía la prueba a4097 hojas/Unicode y se conserva el gate50ms. Artifact CI incluye informes de calendario y forward; sin nuevos permisos/acciones. Regresión final aún por registrar.
