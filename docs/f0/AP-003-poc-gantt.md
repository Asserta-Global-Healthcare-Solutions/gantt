# AP-003 · PoC comparativa del componente Gantt

| Campo | Valor |
|---|---|
| Estado | **Cerrada y validada (2026-11-27) — `P-38` aprobada: renderizador propio virtualizado (`ADR-002`)** |
| Fecha de ejecución | 2026-11-26 |
| Rama / carpeta | `feat/AP-003-poc-gantt` · `poc/gantt-poc/` (desechable; cero código en `apps/` o `packages/`) |
| Stack fijado | **Next.js `16.4.6`** (Turbopack, Active LTS) + **React `19.3.1`** + **TypeScript `5.8.3`** (solo la PoC desechable; el producto usa `5.9.3`, `ADR-001`) |
| Modo de benchmark | **Build de producción (`next build` + `next start`)** — sin métricas de servidor dev |
| Entorno medido | Windows 11 (`win32 10.0.26300 x64`), Intel Core i7-8550U (8 hilos), 15,8 GB RAM, Node `v24.19.0`, Chrome `158.0.8127.88` headless |
| Capturas | `docs/f0/assets/ap-003/{frappe,svar,dhtmlx,custom}-{light,dark}-1440.jpg` |

> **Decisión registrada (`P-38`, 2026-11-27):** aprobado el **renderizador propio virtualizado** en `ADR-002`. DHTMLX Community queda únicamente como alternativa contingente (no aprobada automáticamente por no superar el criterio eliminatorio E2 sin workarounds). Prohibidas bibliotecas Gantt comerciales.

---

## 3.1 Validación metodológica y limitaciones verificadas (pre-ADR-002)

1. **¿La latencia de drag preview (`31,5 / 31,7 ms`) incluye el recálculo real del motor?** **No.** Mide **exclusivamente el renderizado visual** (`setPreviewShift` + `setPreviewNote` + 2×`requestAnimationFrame` en Chrome a 60 Hz ≈ 33 ms). No ejecuta el motor de planificación ni propaga dependencias transitivas durante el arrastre.
2. **Diferencia entre `31,7 ms` (drag preview p95) y `482,88 ms` (oráculo AP-004):**
   - `31,7 ms` corresponde a 2 frames de pintura React/DOM al desplazar visualmente una sola barra.
   - `482,88 ms` corresponde al **verificador desechable** (`poc/engine-oracle/src/schedule.mjs`), diseñado deliberadamente con algoritmos lentos (`Bellman-Ford` por relajación hasta punto fijo `O(V·E)` y calendario recorrido día a día sin tabla de índices) para contrastar de forma independiente el contrato normativo.
   - El motor de producción (`AP-016..019`) implementará tabla de índices de calendario `O(1)` y orden topológico de Kahn `O(V+E)`, cuyo rendimiento real end-to-end se medirá obligatoriamente en F2.
3. **Equivalencia funcional real entre alternativas en la PoC:** las 4 candidatas se ejecutaron sobre el mismo dataset y servidor de producción, pero **no ofrecieron paridad funcional idéntica**:
   - *Frappe:* sin WBS plegable, solo FS sin lag, sin línea base ni virtualización (renderizó los 1.000 nodos y 1.964 flechas en SVG = 17.287 nodos DOM).
   - *SVAR MIT:* virtualizó filas (`25` barras, `50` vínculos), pero `baselines = 0` y `conflictLinks = 0` en edición MIT.
   - *DHTMLX Community:* smart rendering (`22` barras, `38` vínculos, `21` conflictos marcados con `link_class`), pero `addTaskLayer` ausente en Community (`0` nodos de línea base).
   - *Spike propio:* virtualizó filas (`33` filas, `67` vínculos, `37` conflictos, barras de línea base), pero **aún no implementa** varias funciones interactivas de producción (listadas abajo).
4. **Muestras, calentamiento y rigor estadístico:**
   - Primer render: `N = 3` contextos limpios sin fase de calentamiento separada (`pass 0` frío, `pass 1..2` templados; con `N = 3`, `p95` equivale al máximo).
   - Zoom: `N = 6` transiciones (`semana→dia→mes→anio→semana→mes`) medidas a 2×`rAF`.
   - Drag preview: `N = 20` invocaciones sintéticas (`simulateDragPreview`), sin eventos `pointermove` reales ni recálculo.
   - Scroll FPS: `N = 44` deltas de `rAF` (30 pasos verticales hasta `4.500 px` + 15 horizontales hasta `2.400 px`).
5. **Funcionalidades que el spike propio TODAVÍA no incorpora (y prueba obligatoria en F2):**
   - Drag y resize real con puntero/táctil y re-enrutado en vivo de vínculos → `AP-023` (`AT-03`, `AT-16`).
   - Creación y edición interactiva de dependencias FS/SS/FF/SF y lags → `AP-023`.
   - Virtualización horizontal de columnas/ticks y fines de semana en escala Día sobre horizontes multi-año (`> 2.500` días) → `AP-022`.
   - Recálculo isomórfico real del motor durante el drag preview + `preview_mismatch = 0` → `AP-023` (`AT-23`, `ST-22`).
   - Panel acoplado/flotante con `ResizeObserver` (`≥ 480 px`), redimensionamiento de columna Tarea, tooltips ratón+teclado, pantalla completa y preferencias RF-34 → `AP-022` / `AP-015b`.
   - Exportación PDF/PNG local paginada → `AP-045`.
6. **Representación de los 2.000 vínculos durante scroll, zoom y virtualización:**
   - El spike actual filtra vínculos en cada `onScroll` recorriendo los 2.000 enlaces (`maxR >= startRow - 2 && minR <= endRow + 2`). Esto conserva los vínculos largos que atraviesan el viewport aunque ambos extremos queden fuera, pero tiene coste `O(E)` por evento de scroll y genera SVG ancho en escala Día.
   - **Requisito obligatorio para `AP-022`:** indexación espacial por intervalos de fila (interval tree o bloques de 64 filas) + clipping horizontal al viewport visible (capa SVG o Canvas sincronizada al `scrollLeft`) con prueba dedicada de 2.000 vínculos (incluidos vínculos de largo alcance) en `AP-022` y `AP-052`.
7. **Criterios de rendimiento end-to-end obligatorios para F2 (`AP-016`, `AP-022`, `AP-023`, `AP-052`):**
   - Motor real en navegador (Kahn `O(V+E)` + índices calendario `O(1)`) sobre 1.000 tareas / 2.000 vínculos: **≤ 50 ms p95** (objetivo ≤ 20 ms p50).
   - Drag preview end-to-end real (puntero + recálculo isomórfico + pintura): **≤ 100 ms p95** (con `requestAnimationFrame` / coalescing si excede presupuesto de 16,6 ms).
   - `/api/v1/projects/:id/plan/preview` + commit servidor: **≤ 2.000 ms p95** (RNF-03).
   - Primera vista Gantt (1.000/2.000, build producción): **≤ 3.000 ms p95**; scroll vertical y horizontal (incl. escala Día con 2.000 vínculos): **≥ 45 fps sostenidos** (`N ≥ 120` frames tras calentamiento).

---

## 1. Dataset común y verificación con el oráculo AP-004

Las 4 alternativas consumen exactamente el mismo archivo generado por `poc/gantt-poc/dataset/generate.mjs` (semilla fija `20261126`) y validado por `poc/engine-oracle/src/schedule.mjs` (`exit 0`, cálculo del oráculo en `482,88 ms`):

- **1.000 tareas exactas:** 60 grupos WBS (10 fases L1 + 50 subfases L2), 880 tareas hoja y 60 hitos (convención A, P-14).
- **2.000 vínculos acíclicos exactos:** `FS: 936`, `SS: 461`, `FF: 377`, `SF: 226` (con lags 0, positivos y negativos).
- **Semántica completa v1.1:** tareas `AUTO`, `MANUAL`, `FACT_RUNNING`, `FACT_DONE`, **259 conflictos** reales (`MANUAL`/`FACT`), **809 tareas críticas**, **124 avisos** y **línea base congelada**.
- **Horizonte temporal común:** `2026-10-05` → `2033-09-14` (~7 años, dentro del límite de 10 años de AP-004 §3.3).

---

## 2. Versiones fijadas y auditoría de licencias (directas y transitivas)

Instalación limpia con `npm install --ignore-scripts` (**sin `--force` ni `--legacy-peer-deps`**, 0 vulnerabilidades en `npm audit`, 60 paquetes totales inspeccionados en `poc/gantt-poc/bench/licenses-report.json`):

| Paquete | Versión exacta | Licencia verificada (`package.json` + archivo) | Compatibilidad React 19 / Next 16 | Hallazgos forenses reales |
|---|---|---|---|---|
| `next` | `16.4.6` | MIT (`license.md`) | Base Active LTS | Arrastra transitivamente `@img/sharp-win32-x64@0.35.5` (`Apache-2.0 AND LGPL-3.0-or-later`, libvips); evaluar en `ADR-001` (`images.unoptimized` / contenedor Linux) |
| `react` / `react-dom` | `19.3.1` | MIT (`LICENSE`) | Base | 0 alertas |
| `typescript` | `5.8.3` | Apache-2.0 (`LICENSE.txt`) | Base | 0 alertas |
| `frappe-gantt` | `1.2.2` | MIT (`license.txt`) | ⚠️ Fricción | Sin `.d.ts` (fallo TS7016); CSS fuera de `exports` (Turbopack bloquea `frappe-gantt/dist/...`); `custom_class` falla si contiene espacios (`DOMTokenList.add`) |
| `@svar-ui/react-gantt` | `2.8.3` | MIT (`license.txt`) | ✅ `peerDeps >=18` | `package.json` marca `"productTrial": true` y arrastra 16 subpaquetes `@svar-ui/*` + `date-fns@3.6.0` (todos MIT). `baselines` no renderiza en edición MIT sin PRO |
| `dhtmlx-gantt` | `10.1.0` | MIT (`LICENSE.md`) | ⚠️ JS imperativo | 0 dependencias transitivas. Wrapper React oficial es comercial (no usado). `addTaskLayer` **no está disponible en Community MIT** (solo PRO) |
| Render propio (Spike) | — | Propiedad interna Asserta | ✅ Nativo React 19 | 0 dependencias externas adicionales |

**Desglose transitivo total (60 paquetes):** 49 MIT, 5 Apache-2.0, 2 ISC, 1 BSD-3-Clause, 1 0BSD, 1 CC-BY-4.0 (`caniuse-lite`), 1 `Apache-2.0 AND LGPL-3.0-or-later` (`@img/sharp-win32-x64@0.35.5`, transitiva de Next.js, no de las librerías Gantt).

---

## 3. Métricas medidas sobre build de producción (`next build` + `next start`)

Resultados reproducibles de `node bench/run-bench.mjs` (`poc/gantt-poc/bench/bench-results.json`, 3 pasadas por candidata, viewport `1440×900`, Chrome `158`, `axe-core` WCAG 2.0/2.1/2.2 A+AA):

| Métrica | Objetivo RNF-03/07 | **Frappe** (`1.2.2`) | **SVAR** (`2.8.3`) | **DHTMLX Comm.** (`10.1.0`) | **Render propio** |
|---|---:|---:|---:|---:|---:|
| **Primer render p50** | ≤ 3.000 ms | 2.721,95 ms | 1.312,04 ms | 770,41 ms | **485,71 ms** |
| **Primer render p95** | ≤ 3.000 ms | **3.548,36 ms** ❌ | 1.515,28 ms ✅ | 887,68 ms ✅ | **540,06 ms** ✅ |
| **Zoom (Día/Sem/Mes/Año) p50** | — | 44,9 ms | 49,2 ms | 70,5 ms | **30,2 ms** |
| **Zoom p95** | — | **2.224,8 ms** ❌ | 60,7 ms | 92,4 ms | **31,9 ms** |
| **Preview drag p50 / p95** | Fluido | 31,4 / 38,5 ms | **30,0 / 31,0 ms** | 31,3 / 32,3 ms | 31,5 / 31,7 ms |
| **Scroll FPS medio / p5** | ≥ 45 fps | 56,0 / 30,0 fps | **60,0 / 59,9 fps** ✅ | 49,8 / 29,9 fps ⚠️ | **60,0 / 59,5 fps** ✅ |
| **Nodos DOM (1.000 tareas)** | Virtualizado | **17.287** ❌ | 693 ✅ | 1.306 ✅ | **510** ✅ |
| **Memoria JS Heap** | — | 14,13 MB | 8,88 MB | 11,94 MB | **7,23 MB** |
| **WBS 3 niveles plegable** | Obligatorio | ❌ No | ✅ Sí | ✅ Sí | ✅ Sí |
| **4 tipos de vínculo (FS/SS/FF/SF)** | Obligatorio | ❌ Solo FS sin lag | ✅ Sí (50 en viewport) | ✅ Sí (38 en viewport) | ✅ Sí (67 en viewport) |
| **Vínculos de conflicto marcados** | Obligatorio (259) | ❌ 0 marcados | ❌ 0 marcados en MIT | ✅ 21 en viewport (`link_class`) | ✅ 37 en viewport (trazo `3 3`) |
| **Overlay línea base sin PRO** | Obligatorio (D-11) | ❌ 0 nodos | ❌ 0 nodos en MIT | ❌ `addTaskLayer` ausente en MIT | ✅ Nativo (3 px bajo barra) |
| **Integridad del snapshot (1.000 tareas)** | 0 mutaciones | ❌ 1.000/1.000 mutadas (`+1d`) | ⚠️ Intacto **solo** omitiendo `duration` (con `duration` mutó >500 tareas y colapsó `summary`) | ✅ 1.000/1.000 intactas (evitando `type:'project'` y con `auto_scheduling=false`) | ✅ 1.000/1.000 intactas por construcción |
| **Accesibilidad `axe-core` (L / D)** | 0 serias/críticas | ❌ 1 / 1 (`color-contrast`) | ❌ **3 / 3** (`aria-valid-attr-value` crítica + `aria-conditional-attr` 25 nodos + contraste) | ✅ 0 / 0 *(sin teclado WBS completo)* | ✅ **0 / 0** + `treegrid` teclado |
| **Errores de consola** | 0 | 1 (404 recurso) | 0 | 0 | 0 |

---

## 4. Criterios eliminatorios y matriz ponderada (03-ARQUITECTURA §3)

### 4.1 Criterios eliminatorios
| Criterio | Frappe `1.2.2` | SVAR `2.8.3` MIT | DHTMLX `10.1.0` MIT | Render propio |
|---|---|---|---|---|
| **E1** Licencia libre válida uso interno sin PRO | ✅ MIT | ✅ MIT *(alerta `productTrial: true`)* | ✅ MIT | ✅ Interno |
| **E2** Overlays de criticidad, conflictos y línea base sin PRO | ❌ Falla | ❌ Falla (`baselines` y clases por vínculo ausentes en MIT) | ⚠️ Parcial (criticidad y conflictos sí; línea base exige hack sin `addTaskLayer`) | ✅ Cumple |
| **E3** Independencia del motor (sin mutación silenciosa) | ❌ Muta `_end` y solo FS | ⚠️ Requiere omitir `duration` y bloquear `update-task` | ✅ Cumple (con `auto_scheduling=false` y grupos como `task`) | ✅ Cumple por diseño |
| **E4** Integración estable Next.js 16 + React 19 | ❌ Falla CSS exports / sin `.d.ts` | ✅ Cumple | ⚠️ Imperativo (singleton global) | ✅ Cumple |

### 4.2 Puntuación ponderada (escala 0–10)
| Eje (peso oficial) | Frappe | SVAR MIT | DHTMLX Community | Render propio |
|---|---:|---:|---:|---:|
| Capacidad funcional sin PRO (**35%**) | 2,0 | 6,0 | 7,5 | **9,5** |
| Rendimiento 1.000/2.000 (**25%**) | 3,5 | 8,5 | 7,0 | **9,5** |
| Accesibilidad WCAG 2.2 AA y teclado (**15%**) | 3,0 | 3,5 | 6,5 | **9,0** |
| Integración Next 16/React 19 y fidelidad C (**15%**) | 3,0 | 7,0 | 6,0 | **9,5** |
| Licencia y coste total de mantenimiento (**10%**) | 6,0 | 6,0 | 7,5 | **6,5** |
| **Total ponderado (sobre 10)** | **3,08** | **6,40** | **7,03** | **9,10** |

---

## 5. Esfuerzo estimado y valoración cualitativa de mantenimiento (no empírica)

> **Advertencia metodológica:** las estimaciones de esfuerzo inicial y coste de mantenimiento a 2–3 años que figuran a continuación son **juicio técnico cualitativo** basado en la arquitectura observada en la PoC, **no resultados empíricamente demostrados**. Deben revisarse con métricas reales tras `AP-022`/`AP-023` (D-18).

No se favorece ninguna alternativa por rapidez inicial:

1. **Frappe Gantt (`1.2.2`):** **descartada**. Reconstruir WBS 3 niveles, FS/SS/FF/SF, virtualización y línea base sobre Frappe equivale a reescribir la librería entera cargando con su arquitectura SVG sin virtualizar (17.287 nodos DOM).
2. **SVAR React Gantt (`2.8.3` MIT):** rápida de montar inicialmente, pero con riesgos estructurales demostrados en la PoC: la edición MIT no entrega overlays de línea base ni estilizado individual de los 259 vínculos de conflicto, inyecta 3 violaciones `axe-core` (una crítica) en su DOM interno, exige sortear su recálculo interno de `duration`/`summary` y arrastra 16 paquetes `@svar-ui/*` cuya frontera MIT vs PRO depende del proveedor (`productTrial: true`).
3. **DHTMLX Gantt Community (`10.1.0` MIT):** alternativa contingente (no aprobada automáticamente por no superar E2 sin workarounds). Destaca por licencia MIT pura (0 transitivas), `link_class` para conflictos e integridad del snapshot. Límites observados: sin `addTaskLayer` en Community (obliga a workarounds frágiles para línea base y barra real), singleton JS imperativo fuera de React, tematizado complejo sobre C · Asserta y p5 de scroll en 29,9 fps.
4. **Render propio virtualizado (React 19 + TypeScript sobre tokens C · Asserta):** requiere mayor inversión inicial en F2 (`AP-022` y `AP-023`) para completar las capacidades aún ausentes del spike (§3.1.5), pero elimina dependencias comerciales/PRO, hacks sobre DOM ajeno y riesgo de mutación del motor, ofrece 0/0 `axe-core` con teclado nativo, fidelidad exacta con C · Asserta y el mejor margen de rendimiento medido en la PoC.

---

## 6. Decisión aprobada (`P-38`, 2026-11-27 → `ADR-002`)

1. **Solución aprobada:** **Renderizador propio virtualizado** en `packages/gantt-adapter` + `packages/ui` (React 19 + TypeScript, virtualización vertical y horizontal, WBS, capa de dependencias, hitos, ruta crítica, líneas base, drag/resize, zoom/navegación temporal, teclado WCAG 2.2 AA, integración con motor independiente y fidelidad exacta a C · Asserta).
2. **Alternativa contingente (no aprobada automáticamente):** **DHTMLX Gantt Community `10.1.0` (MIT)**, solo en caso de bloqueo material demostrado en F2 que exija nueva decisión explícita.
3. **Descartadas y prohibidas:** **Frappe Gantt**, **SVAR React Gantt MIT** y cualquier biblioteca Gantt comercial/PRO.
