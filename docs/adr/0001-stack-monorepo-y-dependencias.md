# ADR-001 · Stack tecnológico, monorepo, licencias y cadena de suministro

| Campo | Valor |
|---|---|
| Estado | **Aprobado técnicamente (ingeniería) — hosting definitivo pendiente de IT (`P-08`)** |
| Fecha | 2026-11-27 (rev. 2026-11-30) |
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
1. **Stack base fijado (verificado contra el registro npm el 2026-11-30; reemplaza la tabla del 2026-11-27):**
   | Capa | Paquete | Versión verificada | Licencia | Soporte / notas |
   |---|---|---|---|---|
   | Runtime | Node.js LTS | `24.x` (local `24.19.0`) | MIT | Active LTS |
   | Monorepo | `pnpm` | `12.21.0` (`12.22`/`12.23` descartadas: < 14 días) | MIT | Fijado vía `packageManager` en `AP-007` |
   | Framework web/BFF | `next` | `16.4.6` | MIT | **Active LTS** (`nextjs.org/support-policy`) |
   | UI | `react` / `react-dom` | `19.3.1` | MIT | Probado en `AP-003` (build prod verde) |
   | Lenguaje | `typescript` | `5.9.3` (verificado 2026-11-30 con `next 16.4.6`, `typescript-eslint 8.73.0`, `vitest 5.1.0`: sin incidencias de pares ni vulnerabilidades; `6.0.3` y `7.x` descartadas salvo justificación técnica verificable) | Apache-2.0 | Modo `strict: true` |
   | Estilos / tablas | `tailwindcss` / `@tanstack/react-table` | `4.3.5` / `9.3.1` | MIT / MIT | Tokens CSS 1:1 con **C · Asserta** |
   | Validación | `zod` | `4.6.7` | MIT | Validación estricta `.strict()` en `/api/v1` |
   | Logs / fuentes | `pino` · `@fontsource-variable/inter-tight` · `@fontsource-variable/jetbrains-mono` | `10.4.0` / `5.3.0` / `5.3.0` | MIT / OFL-1.1 | Logs JSON sanitizados; fuentes locales sin CDN (`AP-007`) |
   | BD / ORM | `PostgreSQL 17` (imagen `postgres:17.11-alpine3.24` fijada por digest; `17.12` cuando cumpla 14 días o por CVE) · `drizzle-orm` · `drizzle-kit` · `pg` | `0.45.4` / `0.31.11` / `8.23.1` | PostgreSQL / Apache-2.0 / MIT / MIT | Sin DDL en runtime; migraciones expand-contract (`AP-008`) |
   | Pruebas | `vitest` · `@vitest/coverage-v8` · `fast-check` · `@playwright/test` | `5.1.0` / `5.1.0` / `4.10.2` (`AP-016`) / `1.65.1` | MIT / MIT / MIT / Apache-2.0 | Madurez ≥ 14 días verificada el 2026-11-30 (`vitest 5.1.2` y `fast-check 4.11.0` descartadas) |
   | Lint y formato | `eslint` · `@eslint/js` · `typescript-eslint` · `eslint-config-next` · `prettier` | `9.39.5` / `9.39.5` / `8.73.0` / `16.4.6` / `3.10.1` | MIT | `eslint 10` descartado: `eslint-config-next 16.4.6` y sus plugins exigen `eslint ≤ 9`. `eslint 9.39.5` figura como *deprecated* en npm: riesgo registrado, revisar al salir soporte de `eslint 10` en `eslint-config-next`. `typescript-eslint 8.73.0` (publicada el 2026-11-16, ≈ 14 días) se admite por la excepción CVE: corrige `GHSA-g3hv-75wg-m249` (`minimatch`) |
   | Cola (`AP-031`) | `pg-boss` | `12.38.2` (`12.40.0` descartada: < 14 días) | MIT | Se instala en `AP-031`, no en `AP-007` |
2. **Estructura del monorepo:** `apps/{web,worker}` y `packages/{domain,scheduling-engine,database,contracts,authorization,integrations,ui,gantt-adapter}` con tests de arquitectura que impiden imports inversos y garantizan que `packages/scheduling-engine` no importa Node, DOM, ORM ni `Temporal`.
3. **Vía única de mutación (`CH-10`):** todas las mutaciones pasan por `/api/v1`; prohibido mutar mediante Server Actions.
4. **Dependencias transitivas y obligaciones de licencia (`RNF-12`):**
   - **Hallazgo real detectado en AP-003:** `next@16.4.6` arrastra opcional/transitivamente `@img/sharp-win32-x64@0.35.5` (resuelve a `0.35.6` el 2026-11-30; versión flotante transitiva, `AP-007`) (y equivalentes Linux) bajo licencia **`Apache-2.0 AND LGPL-3.0-or-later`** (por `libvips`).
   - **Tratamiento obligatorio en `AP-007`:** (a) dado que la app v1 no gestiona galerías fotográficas de usuario (avatares por iniciales en C · Asserta), configurar `images: { unoptimized: true }` en `next.config.ts` y evitar depender de `sharp` en runtime salvo necesidad aprobada; (b) si `sharp` permanece como dependencia opcional enlazada dinámicamente en contenedor Linux, documentar la atribución y cumplimiento LGPL-3.0 (enlace dinámico, sin modificación de `libvips`) en el archivo `THIRD_PARTY_NOTICES` y el SBOM CycloneDX generado en CI.
   - **Política general de licencias:** permitidas por defecto `MIT`, `ISC`, `BSD-2/3-Clause`, `Apache-2.0`, `0BSD`, `BlueOak-1.0.0`, `CC0-1.0`, `Python-2.0` (`argparse`, solo herramientas de desarrollo), `OFL-1.1` (fuentes locales), `CC-BY-4.0` (datos como `caniuse-lite`); cualquier `GPL`/`AGPL`/comercial queda **bloqueada en CI**; `LGPL`/`MPL` requiere revisión explícita y registro de cumplimiento en SBOM. Resultado verificado el 2026-11-30 sobre el conjunto de `AP-007` (388 paquetes): `MPL-2.0` en `axe-core` y `lightningcss` (solo desarrollo/build; sin modificar, sin distribución) y `Apache-2.0 AND LGPL-3.0-or-later` en `@img/sharp-*` (tratamiento descrito arriba).
   - **Política de cadena de suministro:** lockfile congelado (`--frozen-lockfile`), versiones exactas sin rangos abiertos en dependencias críticas, regla de madurez ≥ 14 días salvo parche CVE, `pnpm audit` / SCA, SBOM y *secret scanning* obligatorios en PR (`AP-007`), GitHub Actions fijadas por SHA completo.
5. **Repositorio corporativo (`P-18`, resuelta):** `https://github.com/Asserta-Global-Healthcare-Solutions/gantt`.

## 4. Pendientes y bloqueos externos
- **`P-08` (IT + Dirección):** proveedor y modelo de operación del hosting UE por contenedores (hipótesis autorizada, acta D-F0-3), proxy y presupuesto. **No bloquea `AP-007`/`AP-008` en local/CI**; bloquea el entorno de preproducción/piloto (`AP-058`, `AP-053`).

## 5. Consecuencias y pruebas
- **Positivas:** stack moderno Active LTS, cero licencias comerciales, motor compartido, cadena de suministro auditable desde el día 1.
- **Negativas:** disciplina estricta en upgrades de `next`/`react` y revisión de licencias transitivas en cada PR.
- **Pruebas:** CI verde en `AP-007` (`lint`, `typecheck`, `test`, `build`, SCA, SBOM, `license-check`, *secret scan*, tests de límites de importación).
