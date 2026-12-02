# AP-009 · Plan de continuación: OIDC, sesiones opacas y Graph

Estado: plan técnico revisado para ejecución con datos sintéticos; no ratifica P-09/P-32/P-33/P-37. Base integration/f1 @ 8ae1039; trabajo en feat/AP-009-oidc-sessions, worktree ap009. RNF-01/10/11/12, RF-01/02, ST-02/03, ADR-004/008.

## Objetivo y subtareas del ticket L

1. AP-009.1: servicio de sesión con reloj inyectable y repositorio PostgreSQL. Token aleatorio 256 bits, solo SHA-256 en tabla session; cookie __Host-asserta_sid Secure/HttpOnly/SameSite=Lax/Path=/, sin Domain. Rotación en login, caducidad absoluta/inactiva, invalidación masiva y usuario local activo comprobado en cada validación.
2. AP-009.2: adaptador openid-client y rutas /api/v1/auth/{login,callback,logout}, GET /api/v1/me. Authorization Code/PKCE/state/nonce de un uso; tenant/issuer/audience/firma/exp/nonce y usuario asignado/activo conocidos por tid+oid. Sin alta automática por email (AP-010), sin perfiles corporativos reales. GET callback solo intercambio de código y cookie Secure; mutaciones con CSRF y comprobación de Origin.
3. AP-009.3: Graph con permiso conceptual User.Read.All y adapter separado, reloj inyectable, revalidación a intervalo configurado y revocación por accountEnabled/signInSessionsValidFromDateTime; simulador aislado para indisponibilidad y límites ST-03. No ampliar scopes ni acceder al tenant real.

## Arquitectura y archivos previstos

apps/web/server/auth: servicio, cookies/CSRF, adaptador OIDC/Graph, composición producción y handler factories. packages/database/src/queries/auth.ts: consultas parametrizadas, transacciones y auditoría mínima sobre la tabla existente, exportadas por el paquete. apps/web/app/api/v1/auth/*/route.ts y me/route.ts: transporte HTTP sin Server Actions. tests/integration/auth*, tests/security/*, tests/e2e/auth* y simulador de pruebas fuera de producción. Catálogo de tabla session existente se conserva; ampliaciones necesarias para estado OIDC se harán con migración expand-only, no almacén global de memoria de producción.

El backend siempre valida. No se incorporan flags AUTH_MOCK, cabeceras de identidad ni bypasses activables desde entorno. Producción construye únicamente endpoints HTTPS Entra del tenant configurado. Solo el código de pruebas compone el simulador loopback y habilita transporte inseguro de openid-client para ese servidor de pruebas. Los secretos no se registran ni se guardan en fixtures.

## Dependencia y alternativa

openid-client 6.9.1 recomendada en el inventario se publicó el 2026-11-20: no cumple madurez a 2026-12-01 y no se conoce excepción CVE aplicable. Se usa la misma biblioteca en 6.9.0, publicada el 2026-11-13 (>=14 días), MIT. Se comprobarán audit, licencia transitiva, lockfile congelado y APIs reales antes de aceptar la instalación. No cambiar stack ni anular minimumReleaseAge. Fuentes: https://github.com/panva/openid-client/releases/tag/v6.9.0 y registro npm oficial.

## Invariantes y decisiones pendientes

8 h/30 min/15 min son parámetros provisionales solo de la batería sintética; no se convierten en ratificación corporativa. P-37 no tiene una opción aprobada: implementar políticas explícitas y probables con reloj inyectable, sin default permisivo ni selección implícita de producción. La composición real exige parámetros explícitos; el despliegue permanece bloqueado por IT/Seguridad. Ningún token/clave de Entra/Graph real entra en pruebas o documentos.

Sin app roles ni capacidades todavía: GET me devuelve identidad mínima, sin conceder platform.admin ni project.read. La denegación de usuarios desconocidos/desactivados forma parte de login y de la sesión. Audit de ALLOW/DENY/ERROR sin tokens ni claims completos; base AP-012 llegará después y no puede ser prerrequisito circular.

## Riesgos, revisión crítica y pruebas

Riesgos principales: fijación/replay, cookies, revocación concurrente, fail-open accidental, SSRF discovery/Graph, filtrado de tokens y confianza en email. Mitigaciones: estado/nonce/PKCE de un uso en PostgreSQL, rutas de proveedor constantes derivadas de UUID de tenant, criptografía nativa y librería OIDC, validación de usuario cada petición, transacciones/bloqueos, errores públicos sanitizados, simulador excluido del build por no ser importado desde producción.

Pruebas positivas y negativas ST-02/03 con firma alterada, tenant/aud incorrectos, nonce/código repetidos, usuario no asignado, fijación, cookies exactas, límite de inactividad/absoluto, revocación masiva y Graph caído/revocación dentro de ventana. Integración real PostgreSQL, HTTP y Chromium; comprobar también despliegue de producción sin bypass. Lint/typecheck/unit/security/integration/E2E/build, audit/license/SBOM/gitleaks y auditoría separada del diff. No declarar nada ejecutado antes de disponer de exit codes reales. Sin nuevos subagentes mientras el workspace no tenga créditos.

## Fuera de alcance

Tenant real y consentimiento IT, administración de usuarios AP-010, evaluador de capabilities AP-011a, permisos de contenido, diseño shell AP-015a, sesiones con CAE, despliegue y merge a main. Ante contradicción normativa detener solo la subparte afectada y registrar la decisión; continuar sesiones/simulador que no dependen de la decisión corporativa.
