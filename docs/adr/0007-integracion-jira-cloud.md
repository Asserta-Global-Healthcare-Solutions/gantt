# ADR-007 · Integración de lectura acotada con Jira Cloud

| Campo | Valor |
|---|---|
| Estado | **Propuesta técnica — pendiente de IT y propietario de Jira (`P-21`; no bloquea F0–F4)** |
| Fecha | 2026-11-27 (rev. 2026-11-30) |
| Responsable | IT + Propietario de Jira (`P-21`) |
| Requisitos | `RF-29`, `RF-30`, `RNF-14` |
| Tickets | `AP-046`, `AP-048`, `AP-049` |

## 1. Contexto
Jira sigue siendo la herramienta de seguimiento de incidencias/desarrollo. Asserta Projects necesita vincular e importar selectivamente referencias de Jira en **solo lectura** sin convertirse en un bypass de permisos de Jira ni sobrescribir la planificación local.

## 2. Decisión técnica propuesta
1. **Edición y autenticación:** Jira Cloud (asumido, confirmar en `P-21`) vía **OAuth 2.0 (3LO)** con app corporativa aprobada por IT (sin pedir API tokens personales a empleados).
2. **Scopes mínimos de solo lectura:** `read:jira-work` (clásico) o `read:issue:jira` (granular) + `offline_access` para *refresh token* rotatorio. Cualquier token con scopes de escritura se rechaza como error de configuración bloqueante (`ST-16`). **Cero escritura en Jira en v1.**
3. **Rotación atómica de *refresh tokens* (`R-07`):** verificado en Atlassian Developer que los *refresh tokens* rotan en cada uso (caducidad 90 días inactividad, ventana 10 min de reutilización). La persistencia del nuevo secreto rotado debe completarse atómicamente antes de cerrar el ciclo de sincronización; si se pierde tras un restore, se alerta y se ofrece reconexión guiada.
4. **Identidad y fuente de verdad (`CH-11`, `E-12`):**
   - Clave estable `(cloudId, issueId)` con `UNIQUE(projectId, cloudId, issueId)` en `external_issue` (`issueKey` visible es mutable).
   - Jira es fuente de verdad para estado externo, clave, URL y resumen externo permitido; Asserta Projects es fuente de verdad para fechas, WBS, dependencias, progreso, esfuerzo, costes y estado local (el estado externo nunca muta el estado local ni fechas).
5. **Prevención de bypass de permisos (`D-17`):**
   - **`audienceMode = linkOnly` por defecto:** solo se almacena clave, URL y `(cloudId, issueId)`; cada usuario abre Jira con sus propios permisos.
   - **`audienceMode = metadata` (estado y resumen):** permitido **únicamente** si el propietario de Jira y el owner del proyecto declaran y auditan que la audiencia del proyecto en Asserta es compatible con la del proyecto Jira de origen. Nunca se importan comentarios, adjuntos ni descripción completa por defecto.
   - Si se revoca el acceso o cambia la compatibilidad de audiencia, se purga la caché de metadatos y se marca el enlace como no disponible (`ST-16`). El resumen importado se trata como texto plano sanitizado contra XSS (`ST-17`).
6. **Sincronización y resiliencia (`RNF-14`):** polling cada 15 min (configurable) en `apps/worker` + botón de refresco manual con rate limit; respeto estricto de `429`/`Retry-After`, backoff exponencial, manejo de `401/403/404/5xx` y cancelación limpia de jobs al desconectar.

## 3. Pendiente y bloqueo exacto
- **`P-21` (IT / Propietario de Jira):** confirmar Jira Cloud, identidad/app OAuth corporativa, proyectos permitidos y procedimiento de declaración de audiencia compatible. **Bloquea `AP-048` y `AP-049` (F5); NO bloquea F0–F4.**

## 4. Pruebas obligatorias
`ST-16`, `ST-17`, `AT-14` (con simulador Jira en CI y sandbox autorizado en `AP-054`).
