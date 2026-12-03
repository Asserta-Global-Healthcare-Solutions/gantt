# PRD — Asserta Projects (v1.1 consolidada)

Versión 1.1 | Fecha: 2026-11-27 (rev. 2026-11-30) | Sponsor: pendiente (`P-01`) | Responsable funcional: pendiente (`P-02`) | Historial v1.0 en commit `0de3056`

## 1. Problema y visión
Centralizar la planificación temporal, ejecución, asignación de personas, horas y costes en una webapp corporativa, evitando planes desconectados y duplicidad con herramientas de incidencias. Gantt será la vista principal (renderizador propio virtualizado, `ADR-002`); las demás vistas operarán sobre las mismas entidades y revisión. Se pretende una alternativa interna inspirada funcionalmente en GanttPRO, con sistema de diseño propio (**C · Asserta**), no una copia visual ni paridad total. Jira conserva su función de seguimiento de incidencias/desarrollo en solo lectura.

## 2. Resultados esperados
- Crear y mantener planes de proyecto con dependencias, calendarios inmutables y conflictos explícitos y auditables.
- Identificar retrasos, ruta crítica, desviaciones respecto a líneas base inmutables y cuellos de botella.
- Visibilizar la capacidad transversal de los equipos y los costes a quienes estén autorizados.
- Reducir la actualización duplicada mediante enlaces y sincronización acotada de Jira (`linkOnly` por defecto).
- Facilitar informes a dirección y entregables exportables sin divulgar datos sensibles ni planes a servicios externos.

Indicadores propuestos para piloto (medir base antes de fijar objetivos definitivos): 100% de proyectos piloto con propietario y calendario; 100% de cambios de planificación auditables; ≥ 90% de tareas planificadas con responsable cuando requieran esfuerzo; 0 dependencias circulares persistidas; ≥ 80% de usuarios piloto capaces de crear un plan básico sin asistencia; medir tiempo de crear/replanificar un proyecto y tasa de errores de importación. No convertir métricas en vigilancia individual.

## 3. Personas y permisos
| Persona | Necesidad | Límites |
|---|---|---|
| Administrador IT (`platform.admin`) | Identidades, equipos, calendarios, conectores, operación | **No adquiere acceso a contenido o costes de proyectos**; prohibida autoasignación (`ADR-004`) |
| Dirección | Cartera, riesgos, costes aprobados | Acceso a cartera (`portfolio.read`) y campos económicos (`financial.read`) solo por concesión explícita con alcance (`P-13`) |
| Jefe de proyecto | Planificar, asignar, aprobar baselines y gestionar miembros | Solo proyectos autorizados; no eleva privilegios globales ni concede capabilities que no posee |
| Miembro | Consultar plan, actualizar sus tareas, comentar y registrar horas | No altera dependencias, presupuesto ni permisos sin concesión; colaboradores miembros editan estado/progreso sin fechas, dependencias ni estimado (`P-28`, instrucción del usuario 2026-12-03) |
| Lector | Consultar plan autorizado | Sin modificaciones; exportación solo con `project.export` |
| Responsable de recursos | Capacidad y asignación transversal | No ve nombres ni contenido de proyectos restringidos sin acceso; datos mínimos de ocupación |

## 4. Alcance cerrado de v1.1
- **P0 piloto:** Entra ID OIDC y sesiones revocables; proyectos/tareas/WBS con responsable principal y colaboradores; Gantt propio virtualizado; motor determinista e isomórfico (con conflictos reconocidos y hechos reales); calendarios inmutables; tabla/Kanban; autorización deny-by-default con alcance y break-glass; auditoría append-only; exportación mínima CSV; gates propios de piloto (`AP-057` seguridad, `AP-058` entorno/backup/restore, `P-20`).
- **P1 v1 completa (obligatoria para aceptación de v1):** ruta crítica CPM v1.1, líneas base inmutables, historial funcional por tarea y proyecto (`RF-33`), preferencias de interfaz versionadas en servidor (`RF-34`), cartera y salud, capacidad y asignaciones, horas y costes, importación/exportación completa (XLSX/PDF/PNG local/JSON), comentarios y notificaciones, plantillas versionadas, Teams Workflows (tenant-restricted) y Jira Cloud solo lectura.
- **No incluido (v1):** IA generativa, app móvil nativa, acceso de clientes externos, multitenancy comercial, facturación/ERP, nómina, fichaje laboral reglamentario, portal público, escritura en Jira, optimización automática de recursos (resource leveling), dependencias entre proyectos, borrador persistente de plan (`D-13`), carga diaria fija de asignación (`P-12`), editor de fórmulas, MPP nativo, calendario como vista independiente y campos personalizados arbitrarios.
- **Exclusión sanitaria (hipótesis de diseño pendiente de ratificación DPD, `P-06`):** no almacenar datos clínicos, identificadores de pacientes, documentación sanitaria ni motivos médicos de ausencia; la app gestiona proyectos internos, no asistencia clínica.

## 5. Navegación, sistema visual C · Asserta y UX (17 pantallas y 7 recorridos)
Referencia visual oficial aprobada: **C · Asserta** (`docs/f0/AP-002a-sistema-diseno-c.md`, claro por defecto y oscuro equivalente, densidades 36/28 px, navegación plegable, panel adaptable por `ResizeObserver` ≥ 480 px). Base de implementación de pantallas: prototipo navegable `AP-002b` (`docs/f0/AP-002b-diseno-completo.md`, 17 pantallas y 7 recorridos, pendiente de cierre visual humano):

- `/`: **Inicio** — mis tareas (responsable/colaborador/asignado), vencimientos, conflictos, hitos, avisos y proyectos recientes.
- `/projects`: **Listado de proyectos** — búsqueda, filtros (estado, cliente, equipo, responsable, archivados), candado de proyecto restringido y creación (vacío o plantilla).
- `/projects/:id/gantt`: **Gantt** — WBS editable + timeline virtualizado, zoom (día/semana/mes/año), filtros no destructivos, hoy, ruta crítica, línea base, barra real vs planificada, conflictos marcados (trazo `3 3`), drag/resize con preview local + confirmación en servidor (diálogo de impacto y reconocimiento de conflictos), deshacer como nueva operación inversa con preview/commit, teclado WCAG 2.2 AA y preferencias persistentes (`RF-34`).
- `/projects/:id/table`: **Tabla de tareas** — edición inline validada, columnas visibles y orden configurables (`RF-34`), campos económicos solo con `financial.read`, filtros no destructivos y misma revisión que Gantt.
- `/projects/:id/board`: **Kanban** — columnas por estado; mover una tarjeta cambia estado y, si registra hechos reales con impacto sobre sucesoras o conflictos, abre el mismo flujo de preview/confirmación que el Gantt (`CH-03`, `P-23`); sin impacto, confirma directamente.
- `/projects/:id/tasks/:taskId` y panel lateral: **Detalle de tarea** — pestañas Detalle (responsable, colaboradores, modo auto/manual, esfuerzos estimado/planificado/real, conflictos, Jira), Comentarios (menciones, aviso privacidad `R-08`), Horas e **Historial (`RF-33`)**.
- `/projects/:id/history` y `/projects/:id/settings`: **Historial del proyecto (`RF-33`)** y **Configuración** (calendario versionado con preview de impacto, miembros, baselines, visibilidad `standard`/`restricted`, solicitud de acceso excepcional break-glass y presupuesto).
- `/projects/:id/costs` y `/projects/:id/import-export`: **Costes y presupuestos** (condicionados a `financial.read/write`, indicador «coste incompleto») e **Importación y exportación** (asistente CSV/XLSX en 5 pasos + exportaciones seguras).
- `/portfolio`, `/resources`, `/timesheets`, `/templates`, `/notifications`: **Cartera**, **Recursos y capacidad**, **Registro de horas**, **Plantillas** y **Notificaciones + Preferencias (`RF-34`)**.
- `/admin`, `/admin/audit`, `/admin/integrations`: **Administración** (usuarios, equipos, calendarios, grants sin autoasignación), **Auditoría de seguridad append-only** (separada de `RF-33`) e **Integraciones Teams y Jira**.

**Estados de interfaz obligatorios (en todas las vistas):** carga, vacío, error recuperable, sin permisos, sesión caducada, conflicto de edición (`409`) y trabajo pendiente de sincronizar. Desktop-first (`1280/1440/1920`); lectura por fases y formularios en móvil (`< 760 px`) sin comprimir el cronograma.

## 6. Flujos de negocio (7 recorridos)
1. **Alta e identidad:** SSO Entra ID single-tenant por `(tid, oid)`; sesiones opacas revocables en servidor; acceso a proyectos solo por membresía o grant explícito con alcance.
2. **Creación de proyecto:** jefe crea proyecto vacío o desde plantilla versionada (sin copiar miembros, horas, costes ni secretos), fija calendario, visibilidad y miembros (el creador es el propietario inicial; la propiedad de un proyecto existente solo cambia por transferencia del propietario vigente); cada cambio de plan se confirma tras su preview (sin borrador persistente).
3. **Planificación y replanificación:** drag/resize o edición → preview local → `POST /plan/preview` en servidor → diálogo de impacto (tareas desplazadas y reconocimiento obligatorio de conflictos nuevos) → `POST /plan/commit` con `expectedRevision` e idempotencia (`409` ante concurrencia, nunca sobrescribir en silencio).
4. **Ejecución de tareas:** pasar a «en curso» registra `actualStart` (≤ hoy); «completada» registra `actualFinish` y `progress = 100`; reabrir exige motivo, borra `actualFinish`, conserva historial y vuelve a «en curso» (`progress < 100`). El progreso no mueve fechas.
5. **Recursos y capacidad:** gestor asigna esfuerzo total a personas/recursos virtuales sin sobrescribir el esfuerzo estimado; detecta sobrecarga diaria sin mover fechas automáticamente; proyectos restringidos redactados para quien carece de acceso.
6. **Horas y seguimiento económico:** miembro registra horas (`borrador → enviada → aprobada → reabierta` con motivo); la aprobación congela la tarifa vigente y calcula coste exacto en EUR decimal (o marca «coste incompleto»); dirección/finanzas autorizados ven desviación y cartera.
7. **Administración, importación e integraciones:** grants con alcance sin autoasignación, break-glass con aprobador distinto y caducidad, importación CSV/XLSX atómica tras preview, exportaciones reautorizadas, alertas Teams en modo tenant y vinculación Jira solo lectura (`linkOnly` por defecto).

## 7. Reglas funcionales de producto
- **Estados:** proyecto (`borrador`, `activo`, `en pausa`, `completado`, `archivado` solo lectura); tarea (`pendiente`, `en curso`, `bloqueada`, `completada`). Prioridades: `baja`, `normal`, `alta`, `urgente`.
- **Hitos:** duración `0`, sin esfuerzo ni asignaciones; convención visual A (`P-14`, frontera en siguiente día laborable).
- **Esfuerzos (`D-12`):** `estimatedEffortMinutes` (entrada manual nunca sobrescrita), planificado (`Σ assignment.totalMinutes`) y real (`Σ time_entry.minutes` aprobadas).
- **Resumen WBS y cartera:** fechas y progreso derivados directamente sobre hojas descendientes (sin promediar subgrupos); peso por esfuerzo estimado si todas las hojas lo tienen > 0, si no por duración laboral (sin mezclar pesos); hitos excluidos del peso (si solo hay hitos: completados/total).
- **Salud determinista (sin IA, con motivo y fecha de cálculo):** rojo si hito/plazo vencido no completado o tarea crítica vencida; ámbar si fin previsto supera línea base, sobrecarga o tarea bloqueada; verde sin alertas; gris sin plan válido o inactivo.

## 8. Aceptación de producto
- **Piloto:** F0–F3 core + gates propios de piloto (`AP-035`, `AP-057`, `AP-058`); proyectos sintéticos y luego proyectos reales aprobados sin datos sanitarios; UAT por roles.
- **V1 completa:** F0–F6 aprobadas, `RF-01..34` y `RNF-01..14` trazados a pruebas, integraciones validadas en sandbox y tenant autorizado, 0 bloqueantes ni vulnerabilidades altas/críticas sin excepción aprobada, restore verificado, manuales y propietario de operación. **La aceptación funcional no implica cumplimiento ni certificación ENS.**
