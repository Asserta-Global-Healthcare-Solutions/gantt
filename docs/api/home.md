# Inicio personal — AP-015a

`GET /api/v1/me/home?q=&status=open` devuelve el contrato [HomeDashboard](../../packages/contracts/src/home.ts). Actor y organización proceden exclusivamente de la sesión opaca y la configuración servidor. Antes de leer contenido se valida sesión/estado de directorio y se aplica `project.read` a cada proyecto. `platform.admin` no concede contenido.

| Parámetro | Contrato |
|---|---|
| `q` | Texto, máximo 120 caracteres; busca sin distinguir mayúsculas en nombre de tarea, nombre y código de proyecto. Se recorta antes de comparar. Predeterminado vacío. |
| `status` | `open` (predeterminado: excluye completadas), `all`, `completada`. |

Parámetros desconocidos, repetidos o inválidos: `400 INVALID_REQUEST`. Sesión ausente/revocada/actor inactivo: `401`; configuración, directorio o infraestructura indisponible: `503 HOME_UNAVAILABLE`. Las respuestas son `no-store`, `Vary: Cookie`, `nosniff`, con identificador de correlación. No hay mutación ni identidad por cabecera/query. El cierre de sesión usa el endpoint POST existente con CSRF de `/api/v1/me`.

La lectura usa una transacción PostgreSQL `REPEATABLE READ READ ONLY`: autorización y datos pertenecen a la misma instantánea. Una revocación confirmada se aplica en la siguiente lectura; no se afirma cancelación retroactiva de peticiones en vuelo. Consultas de tareas, colaboradores, calendarios y conflictos se limitan a proyectos autorizados. No devuelve importes, esfuerzo estimado, correos, OID, tokens ni historial económico.

Las fechas mostradas se calculan en servidor con `evaluatePlan` y el mismo motor/calendario que preview/commit. React solo formatea los textos civiles recibidos. Un plan inválido se omite de tareas/indicadores y aumenta `invalidPlanProjects`; no se fabrican fechas. Los proyectos archivados conservan su entrada de listado, pero no aportan tareas/hitos/conflictos activos.

`tasks` incluye responsable o colaborador, máximo 100 ordenadas por fecha mostrada e ID; `totalMatching` y `hasMore` permiten conocer el límite tras aplicar búsqueda/estado. Los indicadores cuentan el conjunto personal completo sin esos filtros. `milestones`: proyectos accesibles, próximos 14 días inclusivos, máximo 20. `conflicts`: solo tareas personales, revisión vigente del proyecto, máximo 30; se conserva el reconocimiento existente. `projects`: máximo 50 por creación descendente e ID, etiquetados como creados recientemente (sin fingir recencia de visitas). La interfaz muestra estos límites y el alcance de los filtros.

La relación de asignaciones a recursos aún no existe: la ampliación `asignado` de RF-31 se conectará en AP-038. No equivale al cierre completo de RF-31. Preferencias en memoria; persistencia versionada RF-34 en AP-015b. Rutas `/projects` y `/projects/:id/gantt` leen las API existentes con autorización; esta última es un resumen de tareas, con anclas directas, hasta el renderizador AP-022/AP-024.
