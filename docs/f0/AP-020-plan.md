# AP-020 — Rollup de grupos: plan revisado

2026-12-04. RF-04/05/10; RNF-03/10/11. Base main92ce661, PR18 fusionada externamente y CI b016be2 [47107625871](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/47107625871) verde, API comprobada. Rama feat/AP-020-group-rollup, worktree ap020. README/AGENTS/estado, RF, ADR-003 y contrato1.1.1 §9 revisados. Autorización permanente técnica; sin merge/despliegue.

## Objetivo e invariantes

Componer schedulePlan(ProjectInput) con el forward verificado y agregación iterativa postorden. Fase rollup explícita, sin CPM inventado (AP-027) ni DB/preview (AP-021). Grupo class=GROUP con índices/fechas envolventes de hojas descendientes, hitos incluidos, mínimo/máximo de fechas mostradas por separado de índices. Vacío, incluidos solo subgrupos vacíos: fechas/progreso null. Deadline de grupo compara fin mostrado no nulo; no inventar avisos AUTO/hechos en GROUP.

Progreso sobre hojas directamente: estadísticas sin redondear de duración/esfuerzo por tarea, presencia de estimación positiva en todas las tareas, conteo de hitos/completados. Hitos excluidos de peso cuando hay tareas; solo hitos usa proporción completados. FACT_DONE=100. BigInt para sumas/productos exactos y único half-up final, no promediar subgrupos ni mezclar pesos. Agregados O(V+WBS), sin listas de descendientes repetidas/recursión; entrada/hechos/estimados intactos, hojas/conflictos/huella idénticos al forward del mismo input.

## Archivos y alcance

engine/rollup/{types,schedule,index}.ts y export del motor; golden/support, unitarias/propiedades con oráculo que enumera hojas, Node/Chromium. Factorizar solo generador sintético del benchmark AP-019 para conservar su hash/dataset; añadir benchmark integrado1000 filas (900 hojas+100 grupos),2000 vínculos,50 muestras/20 calentamiento,semilla/hardware/versiones y gate p95≤50ms. Mantener benchmark forward anterior1000 hojas/2000 y su huella conocida. Script rendimiento/artifact existentes incluyen nueva medida. Sin paquetes/lockfile, UI, DB, endpoints o ADR nuevos.

El gate P0 integrado cubre validación/calendario/Kahn/forward/horizonte/conflictos/avisos/rollup/canonicalización/SHA. CPM se mide cuando AP-027 exista; no se declara API/SLO/CPM completo. Solo cerrar técnicamente el pendiente de AP-019 si ese gate pasa; ningún merge a main por el agente.

## Riesgos, alternativas y verificación

No aceptar un forward ajeno/incoherente como entrada pública del rollup: composición interna del mismo ProjectInput. Parent/grupos y ciclos se validan antes de agregar. Estadísticas aditivas exactas evitan errores por subgrupos vacíos, estimaciones incompletas/cero y redondeos intermedios. Rango numérico de pesos puede superar MAX_SAFE_INTEGER en agregados aunque cada entrada sea segura: conservar con BigInt, salida progreso0..100. No se asigna progreso/fechas manualmente a grupos.

Baseline frozen install0,681 pasadas/53 omitidas y typecheck0 antes de editar. Ejecutar WBS-01..07 sin modificar fixtures/firmas; unitarias para árboles profundos/vacíos, pesos mixtos, solo hitos, hechos no laborables, límites numéricos y errores sin salida parcial. Propiedades con enumeración independiente de descendientes, cociente/resto para redondeo, permutación y hojas invariantes; isomorfía de resultados completos. Cobertura focalizada≥90%, lint/typecheck/unitarias/build/native benchmark. Revisión separada del autor, no independiente. Registrar fallos/resultados/comandos, docs/traza/backlog/commit/push/PR/CI; revisión humana de merge pendiente.
