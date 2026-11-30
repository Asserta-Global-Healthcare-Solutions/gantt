# ADR-009 · Sistema de diseño C · Asserta, preferencias RF-34, importación y exportación

| Campo | Valor |
|---|---|
| Estado | **Aprobado técnicamente (C · Asserta y RF-34 aprobados; AP-002b pendiente de cierre visual humano; `P-19`/`P-25` pendientes)** |
| Fecha | 2026-11-27 (rev. 2026-11-30) |
| Responsable | Producto / UX / Arquitectura (recursos corporativos: Marketing `P-25`; headless worker: Arquitectura/IT `P-19`) |
| Requisitos | `RF-22`, `RF-23`, `RF-24`, `RF-31`, `RF-34`, `RNF-02`, `RNF-07`, `RNF-08` |
| Tickets | `AP-002a`, `AP-002b`, `AP-015a`, `AP-015b`, `AP-026`, `AP-042`, `AP-043`, `AP-044`, `AP-045` |

## 1. Contexto
La interfaz debe ser propia, coherente en 17 pantallas, accesible (WCAG 2.2 AA), libre de activos copiados o CDNs externos, con preferencias sincronizadas entre dispositivos (`RF-34`) y con importación/exportación seguras que nunca divulguen planes a servicios externos ni ejecuten fórmulas o macros.

## 2. Decisión
1. **Sistema de diseño oficial — Dirección C · Asserta (`AP-002a` cerrado, `AP-002b` base de implementación):**
   - Tokens oficiales fijados en [AP-002a-sistema-diseno-c.md](../f0/AP-002a-sistema-diseno-c.md), mapeados 1:1 a CSS custom properties + Tailwind v4 en `packages/ui` sin paletas paralelas.
   - Fuentes locales OFL-1.1 (`Inter Tight Variable`, `JetBrains Mono Variable`) e iconos `lucide` (ISC), sin CDN. Identidad provisional (`--brand`) sustituible por tokens al recibir el manual corporativo (`P-25`).
   - Las 17 pantallas y 7 recorridos de [AP-002b-diseno-completo.md](../f0/AP-002b-diseno-completo.md) constituyen la base de implementación (cierre visual final aplazado a `AP-015a`; `P-30` → `AP-015a`/`AP-052`; `P-31` → `AP-022`/`AP-052`; acta del Gate F0).
2. **Preferencias de usuario versionadas en servidor (`RF-34`, `P-29` aprobada, ticket independiente `AP-015b`):**
   - Esquema cerrado y versionado (`schemaVersion = 1`) prohibiendo almacenes KV arbitrarios:
     - `user_preference` (global 1:1): `theme`, `density`, `defaultZoom`, `navCollapsed`, `panelMode`, `panelWidthPx (300..560)`, `taskColWidthPx (140..420)`.
     - `user_view_preference` (por proyecto y/o vista): `(userId, projectId?, viewKey)` sobre catálogo cerrado de vistas y columnas (`zoom`, `visibleColumns`, `columnOrder`; columnas económicas filtradas por `financial.read`).
   - API `/api/v1/me/preferences` (`GET`, `PUT`, `PUT /views/:viewKey`, `PUT /projects/:projectId/views/:viewKey`, `POST /reset`) con Zod `.strict()`, adaptación no destructiva entre viewports (`1920/1280/390 px`) y aislamiento estricto por `userId` (`AT-24`, `ST-23`).
3. **Importación CSV/XLSX segura (`RF-23`, `AP-042`, `AP-043`, `ST-14`):**
   - Límites iniciales: **≤ 10 MB** y **≤ 10.000 filas** (configurables); no confiar en MIME (validar firma binaria y estructura ZIP contra ZIP bombs); parser sin ejecución de macros ni evaluación de fórmulas (`exceljs` `4.4.0` MIT o parser streaming equivalente validado en `AP-042` sin vulnerabilidades abiertas).
   - Flujo obligatorio: carga a `import_stage` → mapeo de columnas → validación completa fila/columna (tipos, ciclos, prohibición de vínculos a grupos, normalización explícita de inicio no laborable) → preview trazable con expiración → commit atómico e idempotente (`expectedRevision` + `idempotencyKey`). Un lote con errores bloqueantes escribe **0 filas**.
4. **Exportación segura y render local PDF/PNG (`RF-22`, `RF-24`, `P-19`, `AP-026`, `AP-044`, `AP-045`):**
   - **CSV/XLSX:** respeta filtros activos y permisos vigentes (campos económicos omitidos sin `financial.read`); neutralización obligatoria de inyección de fórmulas (prefijo seguro ante `=`, `+`, `-`, `@`, `\t`, `\r`, `ST-17`).
   - **JSON:** esquema versionado (`schemaVersion`), sin secretos ni campos no autorizados (importación JSON fuera de v1).
   - **PDF/PNG (`P-19`):** render **100% local en `apps/worker`** mediante Chromium headless aislado (`playwright` `1.65.1`, Apache-2.0, sin red externa, sandbox activo, límites de tiempo/memoria/resolución y layout paginado sobre una vista de impresión del propio renderizador C · Asserta); prohibido enviar planes a servicios SaaS externos.
   - **Almacenamiento y descarga:** artefactos en almacén privado cifrado con **TTL de 24 h**, sin URLs públicas persistentes; tanto la ejecución del job como cada descarga revalidan permisos vigentes (`404` si el acceso se revocó tras encolar, `ST-07`).

## 3. Pendientes y bloqueos
- **Cierre visual `AP-002b` (Solicitante):** revisión humana de la galería, **aplazada a `AP-015a`** (acta del Gate F0, D-F0-8); validación Safari/Firefox (`P-30`) y NVDA/VoiceOver (`P-31`) aplazadas a `AP-015a`/`AP-022`/`AP-052`.
- **`P-25` (Marketing/Comunicación):** entrega de recursos gráficos corporativos (no bloquea F1–F2; sustitución vía tokens).
- **`P-19` (Arquitectura / IT):** confirmar dotación de contenedor headless aislado en `apps/worker` para `AP-045` (F5; no bloquea F0–F4).
