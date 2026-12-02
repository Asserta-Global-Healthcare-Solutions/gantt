# AP-007 — Reparación de integridad tras merges (2026-12-02)

RNF-11/RNF-12, ADR-001. Base origin/main b0750fb, rama fix/AP-007-main-merge-repair. Plan crítico: retirar solo fragmentos duplicados introducidos al fusionar las ramas históricas AP-008/AP-016 después de AP-009. No refactor, cambio de stack, dependencias, permisos ni migraciones SQL. El historial y los merges humanos se conservan; main no se modifica por el agente.

## Problema y corrección

Inspección de b0750fb: exports DB sin coma por propiedad duplicada; journal cerrado a mitad de documento; scripts duplicados incluyendo placeholders antiguos; declaración const r y expectativa de upgrade duplicadas; opción TS duplicada; cuatro filas antiguas repetidas en backlog. PROJECT-STATUS mezclaba bloques de recuperación obsoletos.

Se conservan los comandos reales de AP-008/AP-009/AP-016, export ./auth, allowImportingTsExtensions y cinco migraciones 0000..0004 con sus timestamps originales. El upgrade sigue contando journal.entries.length+1, no un 3 fijo. Backlog vuelve a 61 IDs únicos conservando el BOM UTF-8 y los estados más recientes verificados; LF. Se recupera el punto de estado posterior a AP-009 y se registra esta incidencia; documentos históricos completos accesibles en Git.

Regresión nueva: JSON válido y sin claves duplicadas, detector negativo anidado (JSON.parse por sí solo acepta duplicados), backlog BOM/61 IDs únicos, índices del journal consecutivos, tags únicos y SQL existentes. No se debilita A1–A6.

## Verificación y revisión

- pnpm install --frozen-lockfile: exit 0, lock sin cambios.
- pnpm lint / pnpm typecheck: exit 0.
- pnpm test: 167 pasados, 102 fixtures futuros omitidos, exit 0.
- pnpm test:integration: 125/125 PostgreSQL 17.11 real, exit 0.
- pnpm build: exit 0.
- pnpm test:e2e: 4/4 Chromium contra build de producción, exit 0. Regresión nueva de integridad incluida (7 casos).
- Auditor independiente /root/audit: solo lectura, sin P0/P1 confirmados. Check Node independiente exit 0: cuatro JSON válidos, backlog BOM/61 IDs únicos, cinco entradas consecutivas con SQL existente; git diff --check exit 0. No afirmó ejecutar suites. Sugerencias P3 de journal y estado actual incorporadas.

Rollback: revertir esta reparación reintroduciría errores sintácticos; cualquier rollback funcional debe preservar JSON válido, los cinco SQL y evidencia. No hay migración ni despliegue. AP-010 se mantiene en su rama; después de publicar esta reparación se integra únicamente como dependencia revisable, nunca a main por el agente.
