# Avisos de terceros (obligaciones de licencia)

Generado a mano en `AP-007` a partir de `pnpm licenses list` (2026-11-30). `pnpm license:check` falla si una dependencia con licencia `LGPL`/`MPL` no figura aquí. SBOM CycloneDX: `pnpm sbom`.

## LGPL-3.0-or-later (con Apache-2.0)

| Paquete | Uso | Tratamiento |
|---|---|---|
| `@img/sharp-*` (binarios `libvips`) | Dependencia **opcional** de `next`. La aplicación fija `images: { unoptimized: true }` y no procesa imágenes de usuario | No se modifica ni se redistribuye `libvips`; en contenedores Linux se enlaza dinámicamente. Obligaciones LGPL: atribución y posibilidad de sustituir la biblioteca. Revisar si se habilita optimización de imágenes (`ADR-001`) |
| `@img/sharp-libvips` (familia de paquetes, incluidos `@img/sharp-libvips-linux-x64` y `@img/sharp-libvips-linuxmusl-x64`) | Bibliotecas nativas opcionales de sharp para Linux, versión 1.3.4 fijada en el lockfile | Misma obligación LGPL-3.0-or-later: conservar atribución/licencias del paquete y acceso al código fuente de libvips, enlace dinámico sustituible, sin modificar libvips. Distribución y fuentes: https://github.com/lovell/sharp-libvips. Este aviso explicita los nombres de los paquetes Linux; no exime ningún paquete del control de licencias |

## MPL-2.0

| Paquete | Uso | Tratamiento |
|---|---|---|
| `axe-core` | Solo desarrollo (vía `eslint-config-next` → `eslint-plugin-jsx-a11y`) | Sin modificar; no se distribuye |
| `lightningcss` (y binarios por plataforma) | Build (vía `@tailwindcss/postcss`) | Sin modificar; no forma parte del artefacto de ejecución |

## OFL-1.1

`@fontsource-variable/inter-tight` y `@fontsource-variable/jetbrains-mono`: fuentes servidas localmente (sin CDN). Se conservan sus ficheros de licencia en el paquete.

## AP-015a additions (2026-12-04)

- lucide-static 1.71.0: ISC, local icon masks only; published 2026-11-10T06:14:09.910Z (24 days old). No direct dependencies. Retain the package ISC copyright/license with redistribution. Source: https://registry.npmjs.org/lucide-static/1.71.0 and https://github.com/lucide-icons/lucide.
- axe-core 4.14.0: MPL-2.0, development accessibility tests only; published 2026-10-05T17:43:36.099Z (60 days old). No direct dependencies. No upstream files modified. Keep MPL-2.0 notices; if redistributing the covered files, make the corresponding covered source available under MPL-2.0. No relicensing of separate application files. Source: https://registry.npmjs.org/axe-core/4.14.0 and https://github.com/dequelabs/axe-core.

Exact versions and release dates verified against npm registry metadata. No runtime third-party network requests or CDN assets.

The full unmodified lucide-static ISC license is distributed with the web assets at `apps/web/public/licenses/lucide-static.txt` (`/licenses/lucide-static.txt`).
