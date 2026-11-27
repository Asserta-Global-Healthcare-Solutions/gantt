# Referencias oficiales verificadas y límites (v1.1)

Última verificación técnica: 2026-11-26 / 2026-11-27. Referencias públicas oficiales; no sustituyen validación en el tenant real ni aprobaciones corporativas.

- **Next.js Support Policy (Active LTS Next.js 16 vs Maintenance LTS Next.js 15):** https://nextjs.org/support-policy (verificado 2026-11-26; `next@16.4.6` MIT, `react@19.3.1` MIT).
- **Esquema Nacional de Seguridad — Real Decreto 311/2022, Anexo II (`BOE-A-2022-7191`):** https://www.boe.es/buscar/act.php?id=BOE-A-2022-7191 (73 medidas, denominaciones oficiales y aplicabilidad categoría MEDIA verificadas el 2026-11-26; cotejo exhaustivo de refuerzos `R1..R5` y DdA pendientes de Seguridad con CCN-STIC 804).
- **OWASP ASVS 5.0.0 (estable 30-05-2025, capítulos `V1..V17`):** https://owasp.org/www-project-application-security-verification-standard/ (verificado 2026-11-26).
- **Microsoft Entra ID — OAuth2/OIDC, PKCE, tokens, assignment required y CAE:**
  - https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow
  - https://learn.microsoft.com/en-us/entra/identity-platform/security-tokens
  - https://learn.microsoft.com/en-us/entra/identity-platform/app-cae-overview (confirmado el 2026-11-26: CAE no revoca cookies de sesión opacas propias de webapps de terceros).
- **Microsoft Graph (`GET /users/{id}`, `accountEnabled`, `signInSessionsValidFromDateTime`, permisos `User.Read.All`, throttling y change notifications):**
  - https://learn.microsoft.com/en-us/graph/api/user-get
  - https://learn.microsoft.com/en-us/graph/permissions-reference
- **Microsoft Teams Workflows / Power Automate HTTP webhook triggers (OAuth tenant vs `Anyone` con SAS `&sig=`):**
  - https://learn.microsoft.com/en-us/microsoftteams/platform/webhooks-and-connectors/how-to/add-incoming-webhook
  - https://learn.microsoft.com/en-us/power-automate/triggers-introduction (verificado 2026-11-26; PoC de Service Principal contra disparador nativo de Teams pendiente en tenant corporativo, `P-22`).
- **Jira Cloud OAuth 2.0 (3LO) y rotación de refresh tokens:** https://developer.atlassian.com/cloud/jira/platform/oauth-2-3lo-apps/ (verificado 2026-11-26: `read:jira-work` / `read:issue:jira`, `offline_access`, rotación por uso, 90 días inactividad, 10 min reutilización).
- **PoC Gantt (`AP-003`) y auditoría forense de paquetes instalados (`node_modules`):**
  - `frappe-gantt@1.2.2` (MIT), `@svar-ui/react-gantt@2.8.3` (MIT), `dhtmlx-gantt@10.1.0` (MIT), `next@16.4.6` (MIT, transitiva `@img/sharp-win32-x64@0.35.5` `Apache-2.0 AND LGPL-3.0-or-later`).
- **Registro npm verificado (2026-11-27) para `ADR-001..010`:** `pnpm@12.23.0` (MIT), `drizzle-orm@0.45.4` (Apache-2.0), `drizzle-kit@0.31.11` (MIT), `pg@8.23.1` (MIT), `zod@4.6.7` (MIT), `pg-boss@12.40.0` (MIT), `graphile-worker@0.18.0` (MIT), `openid-client@6.9.1` (MIT), `@azure/msal-node@7.2.3` (MIT), `tailwindcss@4.3.5` (MIT), `@tanstack/react-table@9.3.1` (MIT), `vitest@5.1.2` (MIT), `fast-check@4.11.0` (MIT), `exceljs@4.4.0` (MIT), `playwright@1.65.1` (Apache-2.0), `pino@10.4.0` (MIT).

## Límites de verificación
No se han consultado sistemas internos de Asserta ni configurado repositorios remotos, registros Entra ID, flujos de Teams ni conexiones Jira reales. Todas las aprobaciones de Dirección, IT, Seguridad, DPD y Finanzas siguen registradas como **pendientes** en [docs/f0/AP-001-05-decisiones-pendientes.md](f0/AP-001-05-decisiones-pendientes.md).
