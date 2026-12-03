# AP-012 — Entrega técnica y revisión

2026-12-03. RF-14, RNF-09/RNF-11; ST-13; ADR-008/010. Rama feat/AP-012-audit-outbox, worktree ap012. Plan revisado bajo autorización permanente de AGENTS.md. [PR #14 abierta](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/14). CI de implementación c4be60b [47059289459](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/47059289459) success en los cuatro jobs; revisión humana pendiente; sin merge a main ni despliegue.

## Cambio e invariantes

- Contrato puro cerrado para diff, invalidaciones outbox y decimales. Metadatos de texto libre sin valores; campos económicos solo field/economic=true. Rechazo de campos desconocidos, getters/prototipos, fechas inválidas, números inseguros y excepciones con contenido privado.
- Migración0005: economic_history numeric exacto sin typmod (modelo05), limitado a los dominios fuente14,2 y14,4 sin redondeo; EUR, FK de actor/proyecto/tarea y trigger de integridad; app solo SELECT/INSERT; triggers contra UPDATE/DELETE/TRUNCATE. Purge separado NOLOGIN sin procedimiento ni retención automática aprobados.
- Migración0006: funciones inmutables y CHECK de payload audit/outbox contra el mismo vocabulario cerrado. Compatibilidad con semillas anteriores verificada al migrar; no modifica ni sanea silenciosamente registros históricos.
- appendMutationEvidence recibe la transacción del mutador; escribe ALLOW, economic_history y outbox en ella. Actor user/job resuelto en DB por identidad interna y org, conserva tid/oid; system sin identidad inventada. Revisión/correlación y timestamps de servidor; valores económicos strings exactos. Campos económicos requieren historial correspondiente y dominio correcto.
- recordFailedEvidence se llama tras rollback y guarda solo DENY/ERROR sin diff de éxito, revisión, excepción o outbox. Administración AP-010 utiliza el escritor común para éxito y fallo; autenticación conserva sus repositorios especializados.
- Lectores internos server-side en transacción read-only/repeatable-read: audit.read con alcance sin conceder contenido; económico con project.read+financial.read. Cero consulta económica desde lector de auditoría. Sin cache; grants revocados403/404 y usuario desactivado404. Consulta limitada a100 filas; API/cursor/historial funcional son AP-056.

## Evidencia real

| Comando | Resultado | Exit |
|---|---|---|
| pnpm lint | ESLint y Prettier correctos | 0 |
| pnpm typecheck | TypeScript estricto correcto | 0 |
| pnpm test | 360 pasados;102 fixtures futuros del motor omitidos | 0 |
| pnpm test:security | 281 pasados; incorpora113 del contrato audit | 0 |
| pnpm test:integration | 250/250 PostgreSQL17.11 real;98 AP-012 nuevos | 0 |
| pnpm build | Next productivo correcto | 0 |
| pnpm test:e2e | 4/4 Chromium Next | 0 |
| pnpm test:auth:e2e | 13/13 Chromium OIDC/Graph locales y DB real | 0 |
| pnpm db:generate | Sin drift tras0005/0006 | 0 |
| pnpm install --frozen-lockfile | Sin cambio de lockfile/dependencias | 0 |
| pnpm audit --audit-level=low | 0 vulnerabilidades conocidas | 0 |
| pnpm license:check | 418 paquetes/13 licencias | 0 |

Pruebas negativas: app y propietario no alteran/truncan historia; app no adopta rol purge; FK cruzadas y valores extremos exactos; dominios inválidos/NaN/Infinity rechazados; comparación del catálogo puro con SQL; rollback tras escribir evidencia y fallo real inyectado en INSERT outbox, con ausencia de las cuatro mutaciones; errores después de rollback no generan éxito; lector auditor no contiene importes; revocaciones locales y separación de capacidades.

Intentos iniciales fallidos conservados en la evidencia de sesión: integración exit1 sin variables; primer .env con BOM no cargó DATABASE_URL (exit1); primer typecheck exit2 por import Drizzle desde web/tests y optional undefined; corregidos sin añadir dependencias. BOM de package.json introducido al editar causó 3 tests de arquitectura fallidos y build exit1; retirado, arquitectura34/34 y suites/build finales correctos. Docker Desktop iniciado; instancia AP-012 aislada puerto55433, sin alterar volúmenes anteriores. No se cuenta ningún intento fallido como éxito.

## Revisión separada, límites y rollback

Revisión separada del autor, **no independiente**: control de permisos, datos económicos, dependencia database→contracts, transacciones, errores, migraciones y diff. Correcciones verificadas: auditor dedicado no requiere project.read; fallo outbox ocurre al INSERT y no antes; correspondencia económica obligatoria; cruce de tarea rechazado. No se afirma carrera de revocación con barrera ni revisión independiente.

El escritor es una primitiva interna, no autoriza mutaciones: cada servicio debe revalidar y bloquear recursos en su propia transacción. Job conserva identidad pero su reautorización al ejecutar corresponde a AP-031. No expone nuevos endpoints o UI; sin capturas. No completa observabilidad AP-050 ni toda ST-01..23. Secret scan remoto verificado por supply-chain en la CI citada; binario gitleaks local no disponible. Revisión humana pendiente.

Rollback de código preserva tablas/historial y constraints; no se propone down destructivo ni DELETE de evidencia. Cualquier ajuste de datos históricos requiere procedimiento separado aprobado. P-34 hashchain/P-35 conservación y P-15 break-glass permanecen pendientes; sin ratificación de Finanzas/DPD/Seguridad ni declaración ENS. Siguiente trabajo AP-013 y partes no bloqueadas de AP-011b, tras recuperar esta evidencia.

La revisión documental final detectó una conversión cp1252/UTF-8 al escribir desde PowerShell. Se reconstruyeron los documentos previos desde Git conservando solo el cambio previsto, y se corrigió la codificación en un commit posterior sin reescribir historial. SBOM CycloneDX generado con pnpm sbom --sbom-format cyclonedx --out test-results/ap012-sbom.cdx.json, exit 0.
