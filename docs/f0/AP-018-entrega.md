# AP-018 — Validación DAG/WBS

2026-12-03. RF-04/05/08/09/10; RNF-10/11. Rama feat/AP-018-dag-validation, worktree C:/repositorios/gantt/wt/ap018. Base main d8c820e: PR16 fusionada externamente, comprobada por API. [Plan revisado](AP-018-plan.md) bajo autorización permanente AGENTS.md. PR/CI remota pendientes de registrar. Revisión humana de merge pendiente; sin merge ni despliegue por el agente.

## Cambio e invariantes

- Contratos propios del motor: ProjectInput, TaskInput, Dependency y catálogo exacto de25 ValidationError. Sin importar dominio/contratos/Node/DOM ni leer reloj; today entra como dato. IDs, fechas, hechos, progreso y esfuerzo no se modifican. Opcionales ausentes se representan con undefined, no null; un adaptador de persistencia deberá omitir los nulos antes de llamar al motor.
- validateProjectInput acumula24 reglas previas, ordena por código e identidad y devuelve calendario/orden solo si toda la entrada es válida. Precondiciones estructurales como IDs únicos, enums, esfuerzo y fechas inválidas fallan explícitamente (ProjectInputError/CalendarInputError), sin ampliar los25 códigos semánticos. No es un parser JSON ni sustituye el esquema del futuro endpoint. Zona IANA se valida con todayIn en el límite del servidor, no con Intl dentro del validador.
- WBS iterativa con memoización: referencias, padre grupo y cadenas de ancestros cíclicas, incluso descendientes que entran en el ciclo. TREE_CYCLE no afirma que cada nodo señalado pertenezca al ciclo. Kahn sobre hojas/hitos, independientemente de clase. Una cola radix binaria obtiene el ID mínimo global disponible en orden lexicográfico UTF-16, también cuando se libera uno menor; sin locale, recursión ni búsqueda lineal por extracción. Grafo O(V+E+longitud de IDs); ordenación de errores aparte.
- UNKNOWN_TASK/SELF_DEPENDENCY/GROUP_DEPENDENCY suprimen solo búsqueda de CYCLE; no otros errores. Duplicados por tupla exacta predecessor/successor/type: se informa cada miembro del conjunto, independiente de permutación. Tipos diferentes entre el mismo par se permiten.
- validatePlanHorizon comprueba después del cálculo ambas fronteras exclusivas s/f mediante Calendar.exceedsHorizon. El catálogo incluye HORIZON_EXCEEDED, pero validar ProjectInput no calcula posiciones: AP-019 debe conectar ese paso. No se afirma que un plan muy largo ya haya sido rechazado por validateProjectInput.

Archivos: packages/scheduling-engine/src/validation/{types,graph,validate,index}.ts y export del motor; tests unitarios, propiedades, soporte golden e isomorfía. Sin paquetes, versiones, lockfile, migraciones, endpoints, UI ni permisos nuevos. Rollback de código sin cambios de datos.

## Evidencia y límites de prueba

Baseline: pnpm install --frozen-lockfile, pnpm test (514 pasadas/102 fixtures futuros omitidos) y pnpm typecheck: exit0. Instalación desde store existente, ninguna dependencia nueva.

- pnpm test, regresión completa:595 pruebas pasadas,72 fixtures de fases posteriores omitidos, exit0.47 unitarias nuevas,4 propiedades y30 casos dorados antes omitidos; no se modifican fixtures ni firmas reviewedBy.
- Propiedades con semillas20261203..06:160 grafos arbitrarios frente a DFS independiente;30 DAG de900..1000 nodos y1500..2000 aristas candidatas (deduplicadas al generar) frente a barrido exhaustivo de prerrequisitos;100 WBS frente a recorrido ingenuo de ancestros;100 permutaciones de errores. Tests adversos de prefijos, Unicode, separadores y claves de objetos; WBS de10000 grupos y cadena de1000 vínculos, sin recursión del producto. No se presenta esto como benchmark del motor ni SLO.
- pnpm test:isomorphism:2/2 Chromium, calendario y validación.231 entradas de validación (30 doradas y201 corpus) comparan JSON de errores/orden byte a byte Node/Chromium. No se serializan funciones del calendario.
- Cobertura V8 focalizada en validation/*.ts, excluidos tests:98.19% ramas,100% líneas/funciones (217/221 ramas; repetida con el corpus denso final). No se atribuye esa cobertura al motor completo. Comando final: pnpm exec vitest run packages/scheduling-engine/src/validation/validate.test.ts tests/golden/engine-golden.test.ts tests/properties/validation.properties.test.ts --coverage --coverage.include=packages/scheduling-engine/src/validation/*.ts --coverage.exclude=**/*.test.ts --coverage.reporter=text --coverage.reporter=json-summary;85 pasadas/72 omitidas, exit0.
- pnpm lint, pnpm typecheck y pnpm build: exit0. Revisión final de diff y UTF-8 antes del commit. Sin cambio DB/autorización/UX: no se ejecutan localmente integración ni E2E de interfaces de otros tickets; CI conserva esas regresiones. SBOM/auditoría/licencias remotas dentro del workflow existente.

Fallos observados: primera ejecución focalizada2 fallos de golden/78 pasadas porque se comparaban hechos de hito aun sin fin; corregido según contrato/fixtures para comparar ambos hechos presentes, sin ocultar errores de estado/hechos faltantes. Dos errores de tipos del soporte y un unused de lint corregidos. Primera regresión instrumentada594 pasadas/1 timeout del oráculo de1000 nodos: ordenaba candidatos en cada iteración; se ordenan una vez y el test admite30s con cobertura, conservando30 casos. Después se reforzaron las aristas mínimas del corpus grande y se repitieron comprobaciones. No se atribuye éxito a intentos fallidos.

## Revisión y continuidad

Revisión separada del autor, no independiente: catálogo/orden/totalidad de errores, prioridad global de Kahn, referencias que suprimen ciclo, hechos y grupos, ausencia de mutaciones y APIs prohibidas, isomorfía y límites de fase. Hallazgos corregidos y verificados con la evidencia anterior; revisión humana de PR pendiente.

AP-018 valida la entrada y habilita AP-019. No implementa scheduling, conflictos calculados, rollup, CPM, inputHash ni preview/commit.72 fixtures futuras siguen omitidas; CAL-07a necesita fechas de AP-019 y no se finge un resultado schedule para habilitarla. AP-014 permanece abierto hasta AP-021. Próximos AP-019 y base genérica AP-017; decisiones corporativas P-04/P-15/P-34/P-35 permanecen pendientes. Sin declaración ENS.
