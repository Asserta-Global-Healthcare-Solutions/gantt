# AP-015a — shell C · Asserta e inicio personal

2026-12-04. Rama `feat/AP-015a-asserta-shell`, worktree `C:/repositorios/gantt/wt/ap015a`, base `c7e0d88`. PR21 incorporada externamente; ningún merge a main por el agente. Entrega técnica revisable, **AP-015a sigue En curso**: aprobación visual humana D-F0-8, Safari real/versiones IT P-30 e integración de asignaciones AP-038 pendientes. No se espera ni se sigue CI por instrucción expresa.

## Ticket / RF / RNF y plan

RF-31 y autorización RF-13; RNF-01/02/07/08/10. [Plan revisado](AP-015a-plan.md), autorización permanente de AGENTS y mandato de continuar con autonomía. Se mantiene C aprobado, sin rediseño ni aprobación corporativa inventada. [Reconciliación previa P1-10](AP-015a-reconciliacion.md); P-15/AP-011b y agregado AP-039 conservan sus bloqueos y controles inoperables en el prototipo.

El alcance entregado es shell, agenda personal y navegación de lectura. Administración conserva una bienvenida para el administrador sin contenido; los editores administrativos y las demás entradas futuras siguen indisponibles. No se ha implementado un editor administrativo nuevo. Este recorte del plan inicial evita presentar controles simulados como producto operativo.

## Archivos y comportamiento

- `packages/ui/src/asserta.css`: tokens oficiales claro/oscuro, geometría editorial, tipografías locales, máscaras Lucide, foco visible, controles para puntero grueso y reducción de movimiento.
- `apps/web/app/_components`: shell compartido, índice plegable, cajón móvil modal con recorrido Tab/Mayús+Tab, Escape/restauración de foco, atajo `[`, salto al contenido, siete estados y logout POST con CSRF. Tema/plegado en memoria; RF-34/AP-015b no se simula con almacenamiento arbitrario.
- `GET /api/v1/me/home`: [contrato y límites](../api/home.md), DTO compartido, lector PostgreSQL y composición servidor con el mismo motor de preview/commit. Búsqueda acotada, estado, fechas, vencimientos, hitos y conflictos vigentes. Indicadores sin filtros; agenda filtrada; límites explícitos.
- `/projects`: listado real autorizado. `/projects/:id/gantt`: resumen de lectura de tareas sobre endpoints existentes, con anclas directas a tareas. No es el renderizador Gantt AP-022 ni el editor AP-024; se indica su disponibilidad futura.
- `poc/ux-ap002b`: correcciones normativas sintéticas e historial como pantalla 18. No se importa el simulador ni sus identidades/query de rol/estado en el producto.

## Invariantes y revisión separada

Revisión separada del autor, **no independiente**: autorización antes de consultar/buscar/contar; consultas e instantánea de permisos `REPEATABLE READ READ ONLY`; admin de plataforma sin contenido implícito; responsables y colaboradores no conceden acceso por sí mismos. No se envían dinero, esfuerzo, correos, OID, tokens ni historial económico. Las respuestas son no-store y los datos anteriores desaparecen ante error de sesión/permiso o durante logout. La revocación se verifica en la siguiente petición, sin afirmar cancelación retroactiva de lecturas en vuelo.

Fechas mostradas calculadas por el motor en servidor, sin derivación UTC o fórmulas de planificación en React. No se modifica el motor, la política central, el historial ni los contratos de mutación. Conflictos solo de la revisión vigente y con reconocimiento conservado. El plan inválido no recibe fechas inventadas. Listas y conteos excluyen contenido inaccesible; proyectos archivados no aportan tareas activas. Ninguna mutación mediante Server Actions.

Hallazgos corregidos y verificados: enlace secundario demasiado pequeño (mínimo 24px, 44px en coarse), recorrido de foco del diálogo y resolución local de iconos en el build. No se han desactivado reglas de lint, axe, permisos ni validaciones para conseguir verde. Las dos identidades y el borrado del último propietario fueron rechazados correctamente en fixtures iniciales, que se sustituyeron por escenarios válidos de membresía y transferencia.

## Comandos reales y evidencia

| Comando | Resultado local |
|---|---|
| Baseline frozen install / test / typecheck | exit0; 765 pasadas y 45 fixtures futuros omitidos |
| `pnpm test` | exit0; 774 pasadas / 45 fixtures futuros omitidos |
| `pnpm test:security` | exit0; 508 pasadas, incluidas 9 HTTP nuevas de inicio |
| `pnpm test:integration` | exit0; 325 pasadas PostgreSQL17 con los 4 casos iniciales de inicio |
| `pnpm exec vitest run --config vitest.integration.config.ts tests/integration/home.test.ts` | exit0; 6 finales, incluidos revisión histórica de conflictos, completadas y límite100/101. Los otros321 ya pasaron en la suite completa; no se atribuye una ejecución completa327 al comando anterior. |
| `pnpm test:auth:e2e` | exit0; 19 Chromium, proveedor OIDC/Graph HTTP sintético y PostgreSQL real; inicio accesible sin AUDA y401 tras logout |
| `pnpm build` | exit0, Next de producción con rutas nuevas |
| `pnpm lint`, `pnpm typecheck` | exit0 |
| `pnpm license:check` | exit0; 419 paquetes /13 licencias |
| `pnpm audit --audit-level=low` | exit0;0 vulnerabilidades conocidas |
| `pnpm install --frozen-lockfile` | exit0; sin drift |
| `node tests/prototype/check-ap002b.mjs` | exit0;10 pantallas, metadatos/identidades/capabilities/estados, propietario, duración8h/P-15, ERROR, excepción6h, lectura financiera sin escritura |
| Shell Chromium/Firefox/WebKit y smoke Next final | En ejecución; completar con salida observada antes del commit de entrega |

No hay migraciones; no procede prueba de migración nueva ni regenerar snapshots. No se repiten benchmarks del motor al no cambiarlo; la nueva lectura agregada no acredita SLO de carga. Sin Safari real, lector NVDA/VoiceOver, integración de tenant corporativo ni pruebas de producción. No se declara cumplimiento ENS.

Pruebas de interfaz usan interceptación HTTP **solo en tests**, nunca banderas en producción. Verifican cinco tamaños1920/1280/390/375/844×390, dos temas, siete estados, filtros, retirada de datos, CSRF, navegación y tema compartido, texto real al200%, foco y axe WCAG2/2.1/2.2AA sin violaciones. La emulación WebKit no equivale a Safari real ni ratifica P-30. Trazas y capturas sintéticas se aíslan en `test-results/shell-e2e` y `test-results/screenshots`; muestras revisables se adjuntan abajo.

Fallos conservados en la salida de sesión: importación `.mjs` omitida en primer comprobador; build con URL de Lucide relativa incorrecta; lint por setters desde efecto (separados carga pura y callback de respuesta); fixtures inválidos; axe target-size y foco; caso con diez auditorías agotaba30s en Firefox/WebKit (dividido por viewport, sin subir timeout); WebKit conservaba estilo calculado del botón desktop oculto al cambiar reduced-motion en móvil (se comprueba el botón Buscar visible). Primeros fallos no se presentan como evidencia válida.

## Dependencias, migración y rollback

Lucide-static1.71.0 ISC publicado2026-11-10 (24d); axe-core4.14.0 MPL-2.0 publicado2026-10-05 (60d), dev y ya transitivo. Ambos sin dependencias directas; versiones exactas, licencia, antigüedad y auditoría verificadas. Iconos según el sistema C oficial, sin lucide-react ni otra biblioteca de Gantt. Lockfile solo incorpora estos enlaces justificados y `@asserta/ui` workspace. [Avisos](../../THIRD_PARTY_NOTICES.md); licencia ISC completa distribuida en `/licenses/lucide-static.txt` junto a los assets locales. Sin fuentes/CDN externos.

Rollback: retirar las páginas/componentes y ruta home/composición, conservando las API y datos existentes; ningún down destructivo. No hay datos que migrar ni preferencias persistidas por revertir. Cambios del prototipo y documentación pueden conservarse como reconciliación normativa.

## Limitaciones, decisiones pendientes y siguiente paso

RF-31 asignado necesita AP-038; no se inventa una tabla de asignaciones. Proyectos recientes significa creación, explícitamente; recencia de visitas no implementada. No se fabrica salud ni una bandeja de actividad/notificaciones antes de sus servicios. Resumen del plan carece de fechas derivadas en cliente y de edición. AP-015b persistirá preferencias; AP-022/AP-024 sustituirán el resumen por Gantt/tabla autorizados. Agregado de lectura sin prueba de carga20usuarios, que permanece AP-052.

AP-002b/D-F0-8 y P-30 pendientes de cierre humano/IT; P-31 sigue AP-022/AP-052. P-04/P-15/P-34/P-35 y restantes decisiones corporativas intactas. Ticket sin cerrar, PR para revisión; continuar trabajo técnico independiente sin esperar CI.

## Capturas sintéticas

Pendientes de copiar desde la ejecución final; no se adjuntan capturas de datos corporativos.

Publicacion: [PR #23 abierta hacia main](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/23), implementacion `fa87be4`, push normal verificado. CI no consultada ni esperada.
