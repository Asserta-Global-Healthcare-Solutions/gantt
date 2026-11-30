# poc/ — prototipos desechables

Código de prueba de concepto de F0 (`AP-002a/b`, `AP-003`, `AP-004`). **No es código de producto**:

- Está fuera del workspace de `pnpm`, de `tsconfig`, de ESLint, Prettier, Vitest y de la CI.
- El código de producción (`apps/`, `packages/`) no puede importar de aquí ni viceversa (test de arquitectura A4).
- Cada subcarpeta mantiene su propio `package.json`/lockfile.
