# AP-016 · Calendario civil e isomorfía

Fecha: 2026-12-01. Estado: implementación y validación local entregadas; revisión humana y CI remota pendientes. `RF-09`, `RNF-10`, `RNF-11`, `ADR-001`, `ADR-003`, engine-contract 1.1.1 §3.
Fecha: 2026-12-01. Estado: implementación validada localmente y en CI de integración; revisión humana pendiente. `RF-09`, `RNF-10`, `RNF-11`, `ADR-001`, `ADR-003`, engine-contract 1.1.1 §3.

Actualización: CI de integración [46639386624](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/46639386624) en `8ae1039`, success en los cuatro jobs. Cobertura local v8 del calendario: ramas 95,45 % (147/154), líneas 97,93 %, exit 0. La revisión humana continúa pendiente.

## Plan y cambio

Continuación del worktree existente: conservar aritmética civil e índice semanal con prefijos de excepciones, revisar todas las entradas, reforzar pruebas y contrastar con un oráculo independiente. Sin reloj, Temporal, Node, DOM ni dependencias externas en producción. `Intl` solo en `calendar/today.ts`; las fechas entran explícitamente. `B`, `Bend`, `dateOf`, minutos por excepción y horizonte de 10 años con ajuste de 29-febrero.

No se ejecuta ni se marca como pasado el motor todavía inexistente. Los 105 casos dorados permanecen intactos: se ejecutan los **3 de kind calendar** y se muestran **102 omitidos** de schedule/distribution/cost/baseline. Propiedades de grafos, inputHash de snapshots y benchmark 1.000 tareas/2.000 vínculos quedan en AP-018/AP-019/AP-020/AP-027 y posteriores, antes de AP-022 según el backlog reconciliado. El oráculo de producción no importa ni copia código de `poc/`.

## Pruebas y auditoría

| Comando | Resultado |
|---|---|
| `pnpm typecheck` / `pnpm lint` en rama | exit 0 ambos |
| `pnpm test` en rama | 60 pasados, 102 omitidos; exit 0 |
| `pnpm test:isomorphism` | 1/1 Chromium, comparación JSON byte a byte; exit 0 (repetida en integración) |
| `pnpm test:performance` | exit 0; semilla fija 20261130, 20 muestras de calentamiento descartadas, 50 muestras × 20.000 operaciones |

`fast-check 4.10.2` (MIT, publicación 2026-09-19T19:34:54.991Z según [npm oficial](https://registry.npmjs.org/fast-check/4.10.2)) compara B/Bend/dateOf y excepciones con un recorrido ingenuo diario implementado aparte con Date UTC. 1.000 ejecuciones por propiedad, semilla fija 20261201; 20.000 fechas para aritmética civil, años 100..9999 para bisiestos y oráculo de regla DST UE para Madrid/Canarias. A1 no se debilita: conserva negativos e incorpora uso de Intl fuera de todayIn y negativos process/window/document.

El auditor independiente ejecutó además 4.500 inversas B/Bend/dateOf y siete zonas inválidas (exit 0). Detectó que una zona ausente podía usar el entorno: se exige zona explícita y se rechazan offsets/valores inválidos. El corpus de isomorfía garantiza calendarios con inicio laborable y consultas efectivas, en vez de omitirlas al generar un inicio inválido. El horizonte expuesto queda congelado. La revisión final del coordinador sobre el árbol combinado es separada, no independiente; no se simula aprobación humana de fixtures.

## Microbenchmark

El script registra Node/V8, sistema operativo, CPU, memoria, commit y árbol sucio, metodología, checksum y p50/p95. Resultado íntegro de una ejecución en [AP-016-calendar-benchmark.json](evidence/AP-016-calendar-benchmark.json). Hardware: i7-8550U, 8 hilos, 15,8 GiB; Windows, Node 24.19.0. La máquina compartía carga con otras verificaciones: son mediciones locales, sin umbral artificial ni extrapolación al motor completo. La CI publica su propio JSON como artefacto.

En la ejecución conservada del árbol combinado: B p50/p95 431,7/1032,7 ns, Bend 384,6/831,3 ns, dateOf 2126/3906,8 ns; construcción p50/p95 206,4/1160,2 µs. No son tiempos de planificar 1.000 tareas ni evidencia del SLO del motor completo.

## Riesgos y siguiente paso

El soporte de zonas depende de datos IANA de Intl de cada runtime; PR-12 compara el corpus en Node y Chromium, no todas las versiones de navegadores. Compatibilidad Safari/Firefox sigue en sus tickets. No cambia UX ni requiere migración de datos. Rollback técnico: revertir consumidores nuevos junto con el paquete; sin persistencia ni datos que transformar. Pendientes: revisión humana de casos nuevos 1.1.1, resto del motor y CI remota de la entrega.
El soporte de zonas depende de datos IANA de Intl de cada runtime; PR-12 compara el corpus en Node y Chromium, no todas las versiones de navegadores. Compatibilidad Safari/Firefox sigue en sus tickets. No cambia UX ni requiere migración de datos. Rollback técnico: revertir consumidores nuevos junto con el paquete; sin persistencia ni datos que transformar. Pendientes: revisión humana de casos nuevos 1.1.1 y resto del motor.
