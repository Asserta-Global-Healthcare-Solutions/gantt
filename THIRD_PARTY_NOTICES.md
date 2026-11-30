# Avisos de terceros (obligaciones de licencia)

Generado a mano en `AP-007` a partir de `pnpm licenses list` (2026-11-30). `pnpm license:check` falla si una dependencia con licencia `LGPL`/`MPL` no figura aquí. SBOM CycloneDX: `pnpm sbom`.

## LGPL-3.0-or-later (con Apache-2.0)

| Paquete | Uso | Tratamiento |
|---|---|---|
| `@img/sharp-*` (binarios `libvips`) | Dependencia **opcional** de `next`. La aplicación fija `images: { unoptimized: true }` y no procesa imágenes de usuario | No se modifica ni se redistribuye `libvips`; en contenedores Linux se enlaza dinámicamente. Obligaciones LGPL: atribución y posibilidad de sustituir la biblioteca. Revisar si se habilita optimización de imágenes (`ADR-001`) |

## MPL-2.0

| Paquete | Uso | Tratamiento |
|---|---|---|
| `axe-core` | Solo desarrollo (vía `eslint-config-next` → `eslint-plugin-jsx-a11y`) | Sin modificar; no se distribuye |
| `lightningcss` (y binarios por plataforma) | Build (vía `@tailwindcss/postcss`) | Sin modificar; no forma parte del artefacto de ejecución |

## OFL-1.1

`@fontsource-variable/inter-tight` y `@fontsource-variable/jetbrains-mono`: fuentes servidas localmente (sin CDN). Se conservan sus ficheros de licencia en el paquete.
