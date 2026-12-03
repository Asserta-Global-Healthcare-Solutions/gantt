# AP-013 — Proyectos, visibilidad y membresías: plan crítico

2026-12-03. RF-03/RF-13/RF-14/RNF-01/RNF-06/RNF-11; ST-01/04/06/11/13. Base origin/main ac75a82 (AP-012 integrado por humano). Worktree ap013, rama feat/AP-013-projects-memberships. Plan revisado bajo autorización permanente de AGENTS.md; sin merge a main ni despliegue.

## Objetivo y archivos

Crear/listar/leer/editar/archivar/restaurar proyectos y administrar miembros por API /api/v1 con sesión/Graph/CSRF. packages/database: servicio con política inyectada y escritor AP-012. packages/authorization: decisiones de membresía y cambios de acceso puras sobre snapshot. apps/web/server/projects: composición con calendario AP-016 y handlers estrictos. Route Handlers delgados, params asíncronos verificados contra documentación Next instalada. Contratos compartidos e índices internos si necesarios, sin nuevas versiones externas. No UI; shell AP-015a.

## Invariantes y decisiones

Snapshot y escritura en la misma transacción; bloqueo organización (NO KEY UPDATE)→actor→proyecto→destinatario y revalidación; expectedRevision requerido y409 visible. Creación exige project.create con alcance org/equipo, project_creation owner inicial en la misma transacción y actor fijado por servidor. UUID, código único por org, calendario/equipo de la misma org y fecha laboral validada con motor civil compartido (sin copiar fórmulas).

404 inaccesible,403 acción prohibida legible. platform.admin no concede contenido ni creación por sí solo. Listado filtra IDs autorizados antes de cargar metadatos. Archivar solo lectura; restaurar es operación explícita excepcional permitida a owner/manager bajo bloqueo. Cambiar visibilidad/equipo solo owner y confirmación explícita de cambio de acceso; se revalida el estado actual al guardar. Cambiar calendario siempre, o inicio/deadline con tareas, requiere futuro preview/commit AP-017/AP-021: fallar explícitamente, nunca dejar fechas derivadas inconsistentes.

Membership.manage no sustituye rol propio suficiente: owner asigna manager/member/viewer; manager solo member/viewer. Nunca autoasignación, modificación propia, retirada/degradación de iguales o superiores, ni capabilityOverrides. Owner de otra persona solo mediante transferencia explícita origin ownership_transfer por owner vigente; preserva el rol del actor, porque las invariantes prohíben que cambie su propio rol y admiten varios owners. No se inventa una excepción de autodegradación. Último owner y origen project_creation protegidos por servicio+DB. Añadir platform.admin a restringido exige owner actuante como aprobador.

P-27 resuelta expresamente por el usuario en esta sesión: retirar a un responsable exige elegir otro usuario activo con acceso vigente o confirmar null («sin responsable»). Sin elección no se retira la membresía. Tareas, revisión, auditoría por tarea, baja de membresía y outbox en la misma transacción; no borrar esfuerzo ni fechas ni historial. No revocar grants adicionales implícitamente: retirar membresía no equivale a retirar todo acceso por otras vías; se comprueba autorización actual en cada lectura. Break-glass AP-011b/P-15 fuera de alcance.

## Riesgos, alternativas y verificación

No delegar autorización al cliente ni importar authorization/motor desde database (matriz A3); inyectar políticas desde servidor. Evitar actualizaciones propias que contradicen triggers; no relajar CHECK. Sin cambios económicos ni creación de calendarios AP-017. Minimizar datos de miembro a identidad interna/rol/nombre visible. Historial sin texto libre; creación/edición y fallos usan AP-012.

Pruebas: baseline unit/typecheck; matriz pura roles/archivo; PostgreSQL real vacío y rollback, creación owner inicial, FK org, laboral y409, permisos y filtro404, cambios de visibilidad confirmados, autoasignación/elevación/igualdad negativas, último owner, P-27 explícito positivo/negativo y atomicidad, revocación local y concurrencia con barrera. Handlers: sesión, Graph, CSRF, JSON estricto y límites, códigos sanitizados, actor nunca desde body. Regresión lint/typecheck/unit/security/integration/build/Next y OIDC E2E; comprobación Drizzle/lock/licencias/audit. Revisión separada del autor, no independiente; PR y revisión humana antes de merge.


## Revisión y resultado

P-27: instrucción textual recibida del usuario: «Permitir elegir otro responsable o “sin responsable”, explícito y auditado». Se registra esa decisión funcional sin atribuir firma a Producto ni aprobar otras decisiones pendientes.

La revisión separada detectó y corrigió invalidación de sesiones del destinatario, bloqueo del actor frente a baja Graph y bloqueo/revalidación del sustituto. La organización usa NO KEY UPDATE para serializar mutadores sin bloquear el KEY SHARE de las FK de auditoría de Graph. Barreras reales observan esperas en pg_stat_activity: dos revisiones concurrentes producen un éxito/un409, y una baja de actor confirmada antes de liberar su fila impide la escritura. Fallo tardío de outbox revierte también sesiones, tareas y membresías.

Archivo mediante archivedAt conserva el estado de negocio; restaurar lo recupera. Si un registro previo solo tiene status=archivado exige destino explícito. No se inventa una transición a borrador. Sin cambios de scope ni excepciones a EP-12. [Entrega y evidencia](AP-013-entrega.md).
