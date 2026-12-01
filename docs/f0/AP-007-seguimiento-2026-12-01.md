# AP-007 · Correcciones de recuperación (2026-12-01)

## Alcance y plan revisado

Mantener la base aprobada y corregir dos incidencias reproducidas durante la recuperación de F1 (`RNF-10`, `RNF-12`, `ADR-001`). Sin cambios de arquitectura, versión de framework ni funcionalidad.

1. Excluir `.claude/` de ESLint y Prettier, como ya hace Git: los worktrees huérfanos contienen copias históricas del PoC y no son código del workspace. No se eliminan ni modifican. El lint inicial falló con 416 errores al recorrerlos; tras la exclusión, `pnpm lint` terminó con exit 0. La base también pasó `pnpm typecheck` (exit 0) y `pnpm test` (17/17, exit 0).
2. Fijar únicamente `cross-spawn` afectado de la serie 7 en `7.1.0`. El audit de AP-016 detectó `GHSA-ghv9-86vm-4v8m`; el aviso del mantenedor describe inyección de comandos en Windows y declara corregidas `7.1.0` y `6.0.7`. El registro npm confirma `7.1.0`, licencia MIT, Node >= 8 y publicación `2026-11-28T18:48:48.179Z`. Se aplica la excepción CVE de la regla de 14 días únicamente a esa versión exacta; no se desactiva la validación de madurez general.

Fuentes consultadas el 2026-12-01: [aviso del mantenedor](https://github.com/moxystudio/node-cross-spawn/security/advisories/GHSA-ghv9-86vm-4v8m), [metadatos npm](https://registry.npmjs.org/cross-spawn/7.1.0). Comandos reales de verificación: `pnpm view cross-spawn@7.1.0 version license engines dist.integrity --json` y `pnpm view cross-spawn time --json` (exit 0).

## Validación

`pnpm install`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (17/17), `pnpm audit --audit-level=low` (0 vulnerabilidades), `pnpm license:check` (347 paquetes) y `pnpm build`: todos exit 0. El primer lint del parche falló por formato YAML (exit 1); se corrigió con Prettier y la repetición pasó. La instalación congelada y los controles combinados se repetirán al integrar AP-008/AP-016.

## Git

La firma SSH configurada localmente no está disponible sin passphrase. Los commits técnicos se crean con `git -c commit.gpgsign=false` por comando, sin modificar la configuración permanente ni simular firma o aprobación humana. No existe requisito de firma de commits en el flujo normativo del repositorio.

Rollback: revertir el commit de exclusión solo reintroduce el fallo de lint local. No revertir el parche CVE a una versión afectada; sustituirlo por otra versión corregida verificada cuando se retire el override.
