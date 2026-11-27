# ADR-001 · Stack tecnológico, monorepo, licencias y cadena de suministro

| Campo | Valor |
|---|---|
| Estado | **Aprobado técnicamente (ingeniería) — hosting definitivo pendiente de IT (`P-08`)** |
| Fecha | 2026-11-27 |
| Responsable | Arquitectura / Responsable técnico (hosting y presupuesto: IT + Dirección, `P-08`) |
| Requisitos | `RNF-08`, `RNF-10`, `RNF-11`, `RNF-12` |
| Tickets | `AP-006`, `AP-007`, `AP-008` |

## 1. Contexto
Asserta Projects necesita un monolito modular en TypeScript con autoridad de backend, motor isomórfico compartido entre navegador y servidor (`D-09`), PostgreSQL como única fuente de verdad transaccional (sin microservicios ni Redis inicial) y cadena de suministro verificable (`RNF-12`, ENS `op.pl.3` y `op.ext.3`). Next.js 15 se encuentra en *Maintenance LTS* según `nextjs.org/support-policy`, por lo que se descarta como punto de partida para un proyecto nuevo.

## 2. Opciones evaluadas
- **Runtime / framework web:** Next.js 16 Active LTS + React 19 (aprobado en AP-003) frente a Next.js 15 Maintenance LTS (descartado) o SPA separada + API Express/Fastify (mayor sobrecarga operativa y doble despliegue).
- **ORM / migraciones:** Drizzle ORM `0.45.x` + `drizzle-kit` + `pg` (SQL explícito, migraciones reproducibles, sin motor binario opaco) frente a Prisma (runtime engine más pesado, menor control de SQL transaccional/exclusion constraints).
- **Gestor de paquetes:** `pnpm` workspaces con lockfile estricto frente a `npm` workspaces.

## 3. Decisión
1. **Stack base fijado (verificado contra registro npm el 2026-11-27):**
   | Capa | Paquete | Versión verificada | Licencia | Soporte / notas |
   |---|---|---|---|---|
   | Runtime | Node.js LTS | `24.x` (local `24.19.0`) | MIT | Active LTS |
   | Monorepo | `pnpm` | `12.x` (`12.23.0` reg.) | MIT | Fijado vía `packageManager` en `AP-007` |
   | Framework web/BFF | `next` | `16.4.6` | MIT | **Active LTS** (`nextjs.org/support-policy`) |
   | UI | `react` / `react-dom` | `19.3.1` | MIT | Probado en `AP-003` (build prod verde) |
   | Lenguaje | `typescript` | `5.8.3` | Apache-2.0 | Modo `strict: true` |
   | Estilos / tablas | `tailwindcss` / `@tanstack/react-table` | `4.3.5` / `9.3.1` | MIT / MIT | Tokens CSS 1:1 con **C · Asserta** |
   | Validación | `zod` | `4.6.7` | MIT | Validación estricta `.strict()` en `/api/v1` |
   | BD / ORM | `PostgreSQL 16/17` · `drizzle-orm` · `drizzle-kit` · `pg` | `0.45.4` / `0.31.11` / `8.23.1` | PostgreSQL / Apache-2.0 / MIT / MIT | Sin DDL en runtime; migraciones expand-contract |
   | Pruebas | `vitest` · `fast-check` · `playwright` | `5.x` / `4.x` / estable | MIT / MIT / Apache-2.0 | Fijar versión con ≥14 días de madurez en `AP-007` |
2. **Estructura del monorepo:** `apps/{web,worker}` y `packages/{domain,scheduling-engine,database,contracts,authorization,integrations,ui,gantt-adapter}` con tests de arquitectura que impiden imports inversos y garantizan que `packages/scheduling-engine` no importa Node, DOM, ORM ni `Temporal`.
3. **Vía única de mutación (`CH-10`):** todas las mutaciones pasan por `/api/v1`; prohibido mutar mediante Server Actions.
4. **Dependencias transitivas y obligaciones de licencia (`RNF-12`):**
   - **Hallazgo real detectado en AP-003:** `next@16.4.6` arrastra opcional/transitivamente `@img/sharp-win32-x64@0.35.5` (y equivalentes Linux) bajo licencia **`Apache-2.0 AND LGPL-3.0-or-later`** (por `libvips`).
   - **Tratamiento obligatorio en `AP-007`:** (a) dado que la app v1 no gestiona galerías fotográficas de usuario (avatares por iniciales en C · Asserta), configurar `images: { unoptimized: true }` en `next.config.ts` y evitar depender de `sharp` en runtime salvo necesidad aprobada; (b) si `sharp` permanece como dependencia opcional enlazada dinámicamente en contenedor Linux, documentar la atribución y cumplimiento LGPL-3.0 (enlace dinámico, sin modificación de `libvips`) en el archivo `THIRD_PARTY_NOTICES` y el SBOM CycloneDX generado en CI.
   - **Política general de licencias:** permitidas por defecto `MIT`, `ISC`, `BSD-2/3-Clause`, `Apache-2.0`, `0BSD`, `CC-BY-4.0` (datos como `caniuse-lite`); cualquier `GPL`/`AGPL`/comercial queda **bloqueada en CI**; `LGPL`/`MPL` requiere revisión explícita y registro de cumplimiento en SBOM.
   - **Política de cadena de suministro:** lockfile congelado (`--frozen-lockfile`), versiones exactas sin rangos abiertos en dependencias críticas, regla de madurez ≥ 14 días salvo parche CVE, `pnpm audit` / SCA, SBOM y *secret scanning* obligatorios en PR (`AP-007`), GitHub Actions fijadas por SHA completo.
5. **Repositorio corporativo (`P-18`, resuelta):** `https://github.com/Asserta-Global-Healthcare-Solutions/gantt`.

## 4. Pendientes y bloqueos externos
- **`P-08` (IT + Dirección):** decisión de hosting (Docker corporativo vs PaaS gestionado UE), proxy y presupuesto. **No bloquea `AP-007`/`AP-008` en local/CI**; bloquea el entorno de preproducción/piloto (`AP-058`, `AP-053`).

## 5. Consecuencias y pruebas
- **Positivas:** stack moderno Active LTS, cero licencias comerciales, motor compartido, cadena de suministro auditable desde el día 1.
- **Negativas:** disciplina estricta en upgrades de `next`/`react` y revisión de licencias transitivas en cada PR.
- **Pruebas:** CI verde en `AP-007` (`lint`, `typecheck`, `test`, `build`, SCA, SBOM, `license-check`, *secret scan*, tests de límites de importación).
