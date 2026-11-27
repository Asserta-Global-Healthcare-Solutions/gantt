# ADR-002 · Renderizador Gantt propio virtualizado

| Campo | Valor |
|---|---|
| Estado | **Aprobado (`P-38`, 2026-11-27)** |
| Fecha | 2026-11-27 |
| Responsable | Solicitante / Responsable técnico + Arquitectura / UX |
| Requisitos | `RF-06`, `RF-07`, `RF-15`, `RF-16`, `RNF-03`, `RNF-07`, `RNF-08`, `RNF-12` |
| Tickets | `AP-003`, `AP-022`, `AP-023`, `AP-045`, `AP-052` |

## 1. Contexto
El Gantt es la vista central de Asserta Projects. Debe renderizar proyectos de hasta 1.000 tareas y 2.000 vínculos acíclicos (FS/SS/FF/SF), 3 niveles WBS, hitos (convención A), ruta crítica, líneas base, barra real frente a planificada, conflictos de planificación con trazo discontinuo, drag/resize con vista previa sin alterar la autoridad del motor backend, accesibilidad WCAG 2.2 AA con teclado y fidelidad total a **C · Asserta** (claro y oscuro, densidades 36/28 px).

## 2. Evidencia de AP-003 (build de producción Next.js 16.4.6 + React 19.3.1)
Resultados detallados y revisión metodológica en [AP-003-poc-gantt.md](file:///c:/repositorios/gantt/gantt/docs/f0/AP-003-poc-gantt.md):
- **Frappe Gantt (`1.2.2`, MIT) — Descartada (`3,08/10`):** incumple E2/E3/E4 y requisitos básicos (sin WBS plegable, solo FS sin lag, sin línea base, 17.287 nodos DOM, render p95 `3.548 ms`, zoom p95 `2.225 ms`, sin `.d.ts`).
- **SVAR React Gantt (`2.8.3`, MIT) — Descartada (`6,40/10`):** en edición MIT no renderiza líneas base ni permite estilizar los 259 vínculos de conflicto individualmente; introduce 3 violaciones `axe-core` internas (1 crítica `aria-valid-attr-value`); muta fechas si se pasa `duration` en días laborables; marca `productTrial: true`.
- **DHTMLX Gantt Community (`10.1.0`, MIT) — Contingencia no aprobada automáticamente (`7,03/10`):** licencia MIT limpia, 0 `axe-core`, snapshot intacto y `link_class` para conflictos; pero `addTaskLayer` **no existe en Community** (incumple E2 para línea base sin hacks frágiles en `task_text`), singleton imperativo fuera de React y scroll p5 de `29,9 fps`.
- **Renderizador propio virtualizado (Spike React 19 + TS) — Seleccionada (`9,10/10`):** render p50/p95 `486 / 540 ms`, zoom p95 `31,9 ms`, scroll `60 fps` (p5 `59,5 fps`), `510` nodos DOM, `7,23 MB` heap, snapshot 100% inmutable, `0/0` violaciones `axe-core` y fidelidad nativa a C · Asserta.

## 3. Decisión
1. **Aprobar el renderizador propio virtualizado** en `packages/gantt-adapter` y `packages/ui` como arquitectura oficial del componente Gantt.
2. **Prohibir bibliotecas Gantt comerciales/PRO.**
3. **DHTMLX Community `10.1.0` (MIT)** queda registrada únicamente como **alternativa contingente** (no aprobada automáticamente): solo se reactivaría mediante un nuevo ADR tras bloqueo material demostrado en F2.
4. **Requisitos obligatorios de implementación (`AP-022` y `AP-023`):**
   - React 19 + TypeScript estricto, consumiendo exclusivamente el snapshot inmutable de `packages/scheduling-engine` (cero fórmulas de negocio o fechas en el adaptador visual).
   - **Virtualización vertical y horizontal:** filas virtualizadas + virtualización horizontal de columnas/ticks y fines de semana en escala Día sobre horizontes multi-año.
   - **Capa gráfica de dependencias (2.000 vínculos):** indexación espacial por intervalos de filas + clipping horizontal al viewport visible (SVG o Canvas sincronizado), conservando vínculos largos que cruzan el viewport y renderizando FS/SS/FF/SF, ruta crítica (`--crit-link`) y conflictos (`--signal`, trazo `3 3`).
   - **Capacidades completas:** WBS 3 niveles plegable, hitos convención A, ruta crítica, líneas base (3 px), barra real vs planificada, drag y resize con puntero/táctil y preview local en vivo + re-enrutado de vínculos, creación/edición interactiva de vínculos, zoom (Día/Semana/Mes/Año) y navegación temporal (`Hoy`), panel acoplado/flotante con `ResizeObserver` (`≥ 480 px`), columna Tarea redimensionable, tooltips ratón+teclado, pantalla completa, preferencias RF-34 y accesibilidad completa por teclado (`role="treegrid"`, `↑↓←→`, `Alt+←/→`, `Enter`, `Esc`).

## 4. Limitaciones del spike y criterios de aceptación de rendimiento en F2
En AP-003 el drag preview (`31,7 ms` p95) midió únicamente renderizado visual sin recálculo del motor, y el spike aún no implementa drag/resize real, edición de vínculos ni virtualización horizontal. Estas limitaciones quedan acotadas con **gates medibles obligatorios en F2 (`AP-016`, `AP-022`, `AP-023`, `AP-052`)**:
- Recálculo real del motor en navegador (Kahn `O(V+E)` + índices calendario `O(1)`) sobre 1.000 tareas / 2.000 vínculos: **≤ 50 ms p95** (objetivo ≤ 20 ms p50).
- Drag preview end-to-end real (puntero + motor isomórfico + pintura + re-enrutado): **≤ 100 ms p95** con coalescing por frame (`rAF`).
- `/api/v1/projects/:id/plan/preview` + commit servidor: **≤ 2.000 ms p95** (`RNF-03`).
- Primera vista Gantt (1.000/2.000, build producción, tras calentamiento, `N ≥ 10`): **≤ 3.000 ms p95**; scroll vertical y horizontal en escala Día con 2.000 vínculos (`N ≥ 120` frames): **≥ 45 fps sostenidos**.
- Prueba `AT-23` / `ST-22`: `preview_mismatch = 0` entre motor cliente y servidor; `0` violaciones `axe-core` + prueba manual NVDA/VoiceOver (`P-31`) y Safari/Firefox (`P-30`).

## 5. Consecuencias
- **Positivas:** control absoluto de accesibilidad, rendimiento, visualización de conflictos/líneas base y fidelidad C · Asserta; independencia total de proveedores y licencias PRO.
- **Negativas:** mayor esfuerzo de ingeniería inicial en `AP-022` y `AP-023` (requiere descomponer en subtareas revisables y reestimar F2 tras F0 según `D-18`). Las valoraciones de TCO a medio plazo se mantienen como juicio técnico cualitativo, no empírico.
