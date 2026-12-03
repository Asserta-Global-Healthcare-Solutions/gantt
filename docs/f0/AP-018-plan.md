# AP-018 — Validación DAG/WBS: plan revisado

2026-12-03. RF-04/05/08/09/10; RNF-10/11. Base main d8c820e (PR16 fusionada por el humano; API comprobada). Rama feat/AP-018-dag-validation, worktree ap018. Autorización permanente AGENTS.md; sin merge ni despliegue.

## Objetivo y alcance

Implementar ProjectInput/TaskInput/Dependency y ValidationError en el motor sin imports externos. Validar todas las reglas previas de contrato1.1.1 §2/4.1/8; acumular errores ordenados por código e identidad, sin devolver orden parcial si hay errores. Validación estructural (IDs únicos, enums, fechas, esfuerzo) falla explícitamente como precondición, separada del catálogo normativo. No normalizar hechos, progreso ni esfuerzo en la entrada.

Grafo WBS iterativo sin desbordar pila. Kahn sobre hojas/hitos, independientemente de clase, con mínimo ID global entre los disponibles. Cola radix binaria sobre unidades UTF-16 (orden lexicográfico UTF-16 de JavaScript, sin locale) para evitar una búsqueda lineal por extracción: coste lineal en V+E y longitud de IDs, incluidos los empates. Ciclos sin referencias inválidas; UNKNOWN_TASK/SELF_DEPENDENCY/GROUP_DEPENDENCY suprimen solo CYCLE, no el resto de errores. Duplicados por par+tipo, nunca por concatenación ambigua.

Catálogo completo de25 códigos;24 son previos y HORIZON_EXCEEDED es posterior. Exponer comprobador de fronteras calculadas con Calendar.exceedsHorizon; AP-019 lo invocará tras calcular. No adelantar scheduling para declarar horizonte evaluado sobre ProjectInput.

## Archivos, riesgos y alternativas

packages/scheduling-engine/src/validation/{types,graph,validate,index}.ts, reexport del motor; tests unitarios/propiedades, soporte golden y prueba Node/Chromium. Sin tablas, endpoints, UI, dependencias, lockfile o ADR nuevos. No reutilizar el oráculo de producción ni copiar su algoritmo: solo fixtures aprobadas; oráculo independiente de pruebas con DFS para detectar ciclos y recorrido exhaustivo de disponibles en grafos pequeños.

Riesgos: errores acumulados frente a precondiciones de esquema, ciclos descendientes sin atribuirlos como miembros del ciclo, determinismo con listas permutadas, grupos derivados y estado ausente, fechas futuras solo si today existe, agenda manual con hechos. Los IDs y entradas se conservan; calendario no laborable no impide validar tareas/grafo. No se afirma completar programación, rollup, hash ni cierre de AP-014.

## Pruebas y revisión

Baseline frozen install, unitarias y tipos antes de cambios. Positivos/negativos por código, orden y acumulación, referencias que suprimen solo CYCLE, ciclos manuales, claves adversas y profundidad WBS. Ejecutar fixtures de error previas sobre paquete real y mantener omitidos casos que necesitan scheduling/horizonte. Propiedades fast-check hasta1000 nodos con DFS independiente; permutación y orden lexicográfico mínimo, inmutabilidad. Isomorfía Node/Chromium sobre validación y orden. Lint/typecheck/unitarias/build, cobertura de ramas focalizada y pruebas arquitectónicas. Sin nueva superficie DB/autorización/UX: no exigir pruebas de esas fases inexistentes; CI conserva regresión completa. Revisión separada del autor, no independiente. Documentar comandos, fallos y límites, commit/push/PR y CI; revisión humana para merge.
