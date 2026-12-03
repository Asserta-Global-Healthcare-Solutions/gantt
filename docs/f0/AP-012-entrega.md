# AP-012 ? Entrega t?cnica y revisi?n

2026-12-03. RF-14, RNF-09/RNF-11; ST-13; ADR-008/010. Rama feat/AP-012-audit-outbox, worktree ap012. Plan revisado bajo autorizaci?n permanente de AGENTS.md. Revisi?n humana y CI remota pendientes; sin merge a main ni despliegue.

## Cambio e invariantes

- Contrato puro cerrado para diff, invalidaciones outbox y decimales. Metadatos de texto libre sin valores; campos econ?micos solo field/economic=true. Rechazo de campos desconocidos, getters/prototipos, fechas inv?lidas, n?meros inseguros y excepciones con contenido privado.
- Migraci?n0005: economic_history numeric exacto sin typmod (modelo05), limitado a los dominios fuente14,2 y14,4 sin redondeo; EUR, FK de actor/proyecto/tarea y trigger de integridad; app solo SELECT/INSERT; triggers contra UPDATE/DELETE/TRUNCATE. Purge separado NOLOGIN sin procedimiento ni retenci?n autom?tica aprobados.
- Migraci?n0006: funciones inmutables y CHECK de payload audit/outbox contra el mismo vocabulario cerrado. Compatibilidad con semillas anteriores verificada al migrar; no modifica ni sanea silenciosamente registros hist?ricos.
- appendMutationEvidence recibe la transacci?n del mutador; escribe ALLOW, economic_history y outbox en ella. Actor user/job resuelto en DB por identidad interna y org, conserva tid/oid; system sin identidad inventada. Revisi?n/correlaci?n y timestamps de servidor; valores econ?micos strings exactos. Campos econ?micos requieren historial correspondiente y dominio correcto.
- recordFailedEvidence se llama tras rollback y guarda solo DENY/ERROR sin diff de ?xito, revisi?n, excepci?n o outbox. Administraci?n AP-010 utiliza el escritor com?n para ?xito y fallo; autenticaci?n conserva sus repositorios especializados.
- Lectores internos server-side en transacci?n read-only/repeatable-read: audit.read con alcance sin conceder contenido; econ?mico con project.read+financial.read. Cero consulta econ?mica desde lector de auditor?a. Sin cache; grants revocados403/404 y usuario desactivado404. Consulta limitada a100 filas; API/cursor/historial funcional son AP-056.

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

Pruebas negativas: app y propietario no alteran/truncan historia; app no adopta rol purge; FK cruzadas y valores extremos exactos; dominios inv?lidos/NaN/Infinity rechazados; comparaci?n del cat?logo puro con SQL; rollback tras escribir evidencia y fallo real inyectado en INSERT outbox, con ausencia de las cuatro mutaciones; errores despu?s de rollback no generan ?xito; lector auditor no contiene importes; revocaciones locales y separaci?n de capacidades.

Intentos iniciales fallidos conservados en la evidencia de sesi?n: integraci?n exit1 sin variables; primer .env con BOM no carg? DATABASE_URL (exit1); primer typecheck exit2 por import Drizzle desde web/tests y optional undefined; corregidos sin a?adir dependencias. BOM de package.json introducido al editar caus?3 tests de arquitectura fallidos y build exit1; retirado, arquitectura34/34 y suites/build finales correctos. Docker Desktop iniciado; instancia AP-012 aislada puerto55433, sin alterar vol?menes anteriores. No se cuenta ning?n intento fallido como ?xito.

## Revisi?n separada, l?mites y rollback

Revisi?n separada del autor, **no independiente**: control de permisos, datos econ?micos, dependencia database?contracts, transacciones, errores, migraciones y diff. Correcciones verificadas: auditor dedicado no requiere project.read; fallo outbox ocurre al INSERT y no antes; correspondencia econ?mica obligatoria; cruce de tarea rechazado. No se afirma carrera de revocaci?n con barrera ni revisi?n independiente.

El escritor es una primitiva interna, no autoriza mutaciones: cada servicio debe revalidar y bloquear recursos en su propia transacci?n. Job conserva identidad pero su reautorizaci?n al ejecutar corresponde a AP-031. No expone nuevos endpoints o UI; sin capturas. No completa observabilidad AP-050 ni toda ST-01..23. Secret scan remoto pendiente; binario gitleaks local no disponible. Revisi?n humana pendiente.

Rollback de c?digo preserva tablas/historial y constraints; no se propone down destructivo ni DELETE de evidencia. Cualquier ajuste de datos hist?ricos requiere procedimiento separado aprobado. P-34 hashchain/P-35 conservaci?n y P-15 break-glass permanecen pendientes; sin ratificaci?n de Finanzas/DPD/Seguridad ni declaraci?n ENS. Siguiente trabajo AP-013 y partes no bloqueadas de AP-011b, tras recuperar esta evidencia.
