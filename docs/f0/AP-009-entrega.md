# AP-009 — OIDC, sesiones opacas y revalidación Graph

2026-12-01. RF-01/RF-02; RNF-01/10/11/12; ST-02/ST-03; ADR-004/008. Continuación de PR #7, fusionada por el humano. Revisión separada del coordinador, no independiente ni aprobación corporativa.

## Resultado técnico

Authorization Code con PKCE S256, state/nonce de un uso, validación de firma RS256 explícitamente habilitada, issuer/audience/exp/tenant y usuario local conocido por tid+oid. Sin alta automática, contraseña local ni identidad por email. Invitados se rechazan tanto por claim acct como por userType Graph. Rutas GET login/callback/me y POST logout bajo /api/v1; errores públicos sanitizados, no-store y correlación del servidor.

Estado previo cifrado AES-256-GCM en cookie __Host HttpOnly/Secure/Lax; solo hash e instantes de consumo en PostgreSQL, compare-and-set concurrente. SID aleatorio de 256 bits, solo SHA-256 persistido; rotación, límites configurados, desactivación local en cada petición, revocación masiva. Logout exige Origin/CSRF y atribuye auditoría a la identidad verificada.

Graph GET /users/oid con User.Read.All y selección id/accountEnabled/signInSessionsValidFromDateTime/userType, sin escritura ni scopes nuevos. Revalidación configurada hasta 15 minutos. Políticas explícitas fail_closed o bounded_grace hasta 30 minutos desde la última comprobación exitosa, alerta inmediata y sin nuevo login durante caída. Respuestas no confiables/credenciales inválidas nunca habilitan gracia. Producción solo HTTPS Entra y Graph con hosts fijos, sin redirecciones externas; simulador solo importado desde tests.

## Migraciones y revisión de seguridad

0003 añade auth_login_attempt transitorio sin tokens/claims/verificador en claro. 0004 añade auth_directory_state con FK a user y marca monotónica del corte de revocación. Esta marca es estado técnico, no un permiso nuevo. Creación de sesión y actualización Graph bloquean el mismo usuario; no puede insertarse tarde una sesión autenticada antes del corte, ni retroceder la marca por respuestas fuera de orden. Baja nunca reactiva un perfil local. Auditoría/outbox y revocación son atómicos; fallo de auditoría revierte cambios.

App mantiene audit_event solo SELECT/INSERT. auth_directory_state solo SELECT/INSERT/UPDATE. Migraciones expand-only: rollback de código conserva tablas y evidencia; no borrar registros ni deshacer marcas de revocación. Limpieza/retención operativa del estado transitorio debe coordinarse con el procedimiento auditado de AP-012/AP-053; no hay credenciales en tablas técnicas.

Entrada pública @asserta/database/auth evita empaquetar migradores/semillas en Next. Revisión manual del diff, rutas, transporte, fallos y concurrencia; ningún control A1–A6 debilitado. Los subagentes anteriores carecen de créditos; esta revisión no se presenta como independiente.

## Pruebas ejecutadas

| Comando | Resultado | Exit |
|---|---|---|
| pnpm lint / pnpm typecheck | Correctos | 0 |
| pnpm test | 160 pasados, 102 fixtures futuros omitidos | 0 |
| pnpm test:security | 88 de autenticación, no toda la matriz futura | 0 |
| pnpm test:integration | 125/125 PostgreSQL 17.11 real; sesiones, un uso concurrente, identidad estable, corte/Guest/baja, rollback y sesión tardía | 0 |
| pnpm test:auth:e2e | 13/13 Chromium + OIDC RSA/Graph HTTP sintéticos + PostgreSQL | 0 |
| pnpm build / pnpm test:e2e | Next productivo, 4/4; configuración inválida falla cerrada | 0 |
| pnpm audit --audit-level=low | 0 vulnerabilidades | 0 |
| pnpm license:check | 418 paquetes, 13 licencias | 0 |
| pnpm sbom --sbom-format cyclonedx --out test-results/ap009-sbom.cdx.json | Artefacto local generado | 0 |

Primeros intentos corregidos: E2E no capturaba redirección callback y probaba raíz (12/13; exit 1); captura explícita de Request, 13/13. Lint detectó import type/argumento sin usar/formato (exit 1), corregidos. Build detectó importación de migrador desde barrel DB (exit 1), entrada runtime pública corregida. Flag SBOM --output no soportado (exit 1), repetido con --out. Ninguno se presenta como éxito inicial.

## Dependencia y fuentes primarias

openid-client 6.9.0 exacto, MIT, publicado 2026-11-13 (>=14 días). 6.9.1 de 2026-11-20 no cumplía madurez y no se instaló. Mismo paquete también como dependencia dev de raíz para importación pública del harness; sin stack nuevo. Licencias y audit verificados.

- [Release oficial 6.9.0](https://github.com/panva/openid-client/releases/tag/v6.9.0); API instalada enableNonRepudiationChecks habilitada, no se confía en omisión de comprobación de firma por canal TLS.
- [Graph Get user](https://learn.microsoft.com/en-us/graph/api/user-get?view=graph-rest-1.0), [user resource](https://learn.microsoft.com/en-us/graph/api/resources/user?view=graph-rest-1.0): consulta por ID, User.Read.All de aplicación, userType y corte de sesiones. Consulta documental 2026-12-01; ningún tenant real contactado.

## Verificaciones adicionales y secretos

`pnpm install --frozen-lockfile` y `pnpm db:generate`: exit 0; sin drift de esquema. Escaneo `gitleaks dir . --redact` detectó ocho claves efímeras generadas por Next exclusivamente dentro de apps/web/.next ignorado (exit 1); se clasificaron por ruta/regla sin mostrar valores, no se incorporan al repositorio ni se amplió la allowlist. El control de publicación es gitleaks sobre historial Git, 61 commits escaneados, 0 secretos, exit 0. [PR #8](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/8) abierta hacia main; CI pendiente de resultado.

## Pendientes reales

P-09/P-32/P-33/P-37 siguen sin ratificar: configuración y consentimiento IT/Seguridad, assignment required, tenant real y verificación real. Ejemplos 8h/30m/15m son únicamente parámetros sintéticos de pruebas. No hay defaults de producción ni bypass. AP-010/AP-011a aportarán administración y autorización de contenido; /me solo identidad mínima y CSRF, ninguna capability concedida. Siguiente AP-010 sin usar credenciales reales ni desplegar.
