# ADR-004 · Identidad Entra ID, sesiones revocables y autorización con alcance

| Campo | Valor |
|---|---|
| Estado | **Propuesta técnica consolidada (`AP-005` revisado) — parámetros y tenant pendientes de IT y Seguridad (`P-09`, `P-13`, `P-15`, `P-32`, `P-33`, `P-37`)** |
| Fecha | 2026-11-27 (rev. 2026-11-30) |
| Responsable | Arquitectura / Seguridad (aprobaciones corporativas: IT, Seguridad, Dirección) |
| Requisitos | `RF-01`, `RF-02`, `RF-13`, `RF-32`, `RF-34`, `RNF-01` |
| Tickets | `AP-005`, `AP-009`, `AP-010`, `AP-011a`, `AP-011b`, `AP-015b`, `AP-057` |

## 1. Contexto
La aplicación es interna single-tenant sobre Microsoft Entra ID. Requiere evitar privilegios implícitos (ni Dirección ni `platform.admin` heredan acceso al contenido de proyectos restringidos), impedir autoasignaciones de permisos y garantizar revocación real de sesiones sin confiar en mecanismos externos no aplicables a cookies propias.

## 2. Opciones evaluadas para OIDC (`D-15`)
| Opción | Licencia | Ventajas | Riesgos / límites |
|---|---|---|---|
| **`openid-client` `6.9.1` (recomendada)** | MIT | Certificada OpenID, PKCE + `nonce` + `state` nativos, superficie mínima, control explícito de validación `iss`/`aud`/`tid`/`exp` y sesión propia opaca en PostgreSQL | Requiere implementar la capa fina de sesión/CSRF en BFF (ya deseada para control total) |
| `@azure/msal-node` `7.2.3` | MIT | SDK oficial Microsoft, cómoda si se requieren flujos complejos de caché de tokens de Graph | Mayor acoplamiento a ecosistema MSAL; menos transparente para BFF web con sesión opaca propia |
| Auth.js / Better Auth | ISC / MIT | Aceleración inicial | Abstracciones de sesión/adaptadores que dificultan control fino de revocación masiva y revalidación Graph |

## 3. Decisión técnica propuesta
1. **OIDC y cliente recomendado:** `openid-client` `6.9.1` (MIT) para flujo Authorization Code + PKCE en servidor (BFF Next.js `/api/v1/auth/*`) contra tenant único Entra ID (`assignment required`, sin invitados en v1, sin contraseñas locales ni bypass en producción). Identidad inmutable `(tid, oid)`; UPN/email solo atributos mutables.
2. **Sesiones opacas revocables en servidor (sin dependencia de CAE):**
   - **Verificado en Microsoft Learn (`AP-005`):** Continuous Access Evaluation (CAE) no revoca automáticamente cookies de sesión propias de una webapp de terceros; **no se confía en CAE**.
   - ID de sesión criptográfico opaco (256 bits) almacenado como **hash SHA-256** en PostgreSQL (`session`), cookie `__Host-asserta_sid` (`Secure`, `HttpOnly`, `SameSite=Lax`), rotación en login, protección CSRF en mutaciones.
   - **Invalidación masiva:** endpoint administrativo y hook interno que revoca todas las sesiones activas de un `userId` (`revokedAt = now()`) de forma inmediata ante baja local, cambio de permisos o incidente.
   - **Objetivos provisionales (pendientes IT/Seguridad):** máximo absoluto **8 h** (`P-32`), inactividad **30 min** (`P-32`), detección de bajas/deshabilitación corporativas en Entra ID **≤ 15 min** (`P-33`) consultando Microsoft Graph `GET /users/{oid}?$select=id,accountEnabled,signInSessionsValidFromDateTime` con permiso mínimo de aplicación **`User.Read.All`**.
   - **Ventana residual de revocación (`P1-7`):** la baja local (`user.active = false`) y la revocación masiva son **inmediatas** y se comprueban en cada petición, SSE y job. Una baja o deshabilitación hecha solo en Entra ID se detecta en **≤ 15 min** (polling Graph) y, como máximo, la sesión vive hasta su inactividad (30 min) o tope (8 h): **no se afirma revocación inmediata desde Entra**. Se verifica con simulador de Graph y reloj inyectable (`ST-03`, `ST-07`); el permiso `User.Read.All` (Application) exige consentimiento de IT y es el mínimo que expone `accountEnabled`/`signInSessionsValidFromDateTime` (`P-33`).
   - **Indisponibilidad de Microsoft Graph (`P-37`):** propuesta **Opción A** — *fail-open* acotado durante ventana máxima de gracia (p. ej. 30 min) con alerta operativa inmediata y paso a *fail-closed* si persiste, manteniendo siempre efectiva la desactivación local inmediata; alternativa **Opción B** — *fail-closed* estricto.
3. **Modelo de autorización deny-by-default con alcance (`D-07`, `D-16`, `CH-08`):**
   - Evaluación obligatoria server-side en toda consulta, mutación, export, descarga, job y SSE (nunca solo UI o middleware).
   - `access_grant(principalType user|team, principalId, capability, scopeType org|team|project, scopeId, includesRestricted, grantedBy, approvedBy?, reason, validFrom, expiresAt?, revokedAt?, revokedBy?)` + `project_member`.
   - **Separación de planos:** `platform.admin` gestiona usuarios, equipos, calendarios y conectores; **no** concede `project.read` ni `financial.read`.
   - **Sin autoasignación:** `CHECK (principalType <> 'user' OR principalId <> grantedBy)` en BD + validación de servicio (`capability ⊆ capacidades del que concede`) + segundo aprobador al modificar la pertenencia propia a un equipo con grants.
   - **Sin escalada por membresía (`EP-12`):** `project_member` y `team_member` llevan `addedBy` NOT NULL con `CHECK (userId <> addedBy …)`; la única excepción es `origin = 'project_creation'` (propietario inicial, solo en la transacción que crea el proyecto, nunca sobre uno existente). La propiedad de un proyecto existente solo cambia por **transferencia** del `owner` vigente a otra persona. `membership.manage` asigna roles ≤ al propio y nunca al propio actor. **No hay `capabilityOverrides`:** las capabilities de cada rol son una tabla cerrada y toda excepción por proyecto es un `access_grant` (aprobado, `capability ⊆ concedente`, con caducidad opcional). Break-glass es un `access_grant` temporal aprobado por tercero y nunca crea membresía. Incorporar a un `platform.admin` a un proyecto restringido requiere aprobación del `owner`. Último `owner` protegido.
   - **Break-glass (`P-15`):** solicitud con motivo, proyecto, capability y duración (8 h defecto, 72 h máx.), aprobador distinto del solicitante que **posea la capability solicitada** (el `owner` del proyecto o un titular de `membership.manage` con alcance `org` designado por Seguridad; «Seguridad» no es un rol del sistema), `expiresAt` obligatorio y ≤ 72 h (`CHECK`, `origin = 'break_glass'`), expiración automática, notificación al `owner` y auditoría con resultado `ALLOW`/`DENY`/`ERROR`; sin vía sin aprobador.
   - **Anti-enumeración (`E-13`):** `404` cuando el recurso de proyecto no es accesible; `403` cuando es legible pero la acción está prohibida.
   - **Aislamiento de preferencias (`RF-34`, `EP-11`):** `user_preference` y `user_view_preference` accesibles exclusivamente por el propio `userId` (ni `platform.admin` puede leerlas o modificarlas); `404` sobre proyectos sin acceso.

## 4. Pendientes corporativos y bloqueo exacto
| Decisión | Responsable | Impacto | Bloquea |
|---|---|---|---|
| `P-09` (tenant Entra, app registration, assignment required, sin invitados) | IT | Registro real de entorno | `AP-009` (no F0 ni `AP-007/008`) |
| `P-32`, `P-33`, `P-37` (8 h/30 min/15 min, Graph `User.Read.All`, política caída Graph) | Seguridad + IT | Parámetros y consentimiento Graph | `AP-009` |
| `P-13` (`portfolio.read` sobre proyectos restringidos) | Dirección + Seguridad | Visibilidad agregada cartera | `AP-011b`, `AP-034` |
| `P-15` (aprobadores y plazos break-glass) | Seguridad | Flujo de acceso excepcional | `AP-011b` |
| ~~`P-27` / `P-28`~~ | Instrucciones expresas del usuario 2026-12-03, sin firma atribuida a Producto | P-27 sustituto o sin responsable explícito/auditado; P-28 miembros responsables/colaboradores solo estado/progreso, sin fechas/dependencias/estimado; horas propias según RF-20 | P-27 verificada AP-013; P-28 base AP-014.1, cierre de AP-014 pendiente del motor |

## 5. Pruebas obligatorias
`ST-01..ST-09`, `ST-11`, `ST-23`, `AT-01`, `AT-15`, `AT-21`, `AT-24` (matriz positiva y negativa de IDOR, tenant ajeno, autoasignación en servicio y BD, break-glass, revocación tardía de SSE/jobs/descargas y aislamiento de preferencias).
