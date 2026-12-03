# AP-012 â€” AuditorÃ­a, historial econÃ³mico y outbox: plan crÃ­tico

2026-12-02 (revisado 2026-12-03). RF-14/RNF-09/RNF-11, ST-13; ADR-008/010 y modelo05. Base tÃ©cnica AP-011a PR #13, rama feat/AP-012-audit-outbox. AP-011b break-glass detenido por laguna de concedente y P-15; este ticket es independiente. Sin desplegar ni merge a main.

## Objetivo y lÃ­mites

Escritor transaccional comÃºn de audit_event+outbox, contrato de diff cerrado y sanitizado, economic_history append-only con lectura separada por financial.read. Contexto de actor/correlaciÃ³n del servidor; actor user/job conserva tid+oid y org, system sin usuario inventado. Ã‰xito y outbox solo en misma transacciÃ³n; DENY/ERROR tras rollback sin copiar excepciones. Snapshot de autorizaciÃ³n Ãºnico de AP-011a; lectura de auditorÃ­a exige audit.read, no project.read por sÃ­ solo.

No introducir worker pg-boss (AP-031), rutas de historial UI (AP-056), retenciÃ³n/purga automÃ¡tica sin P-35 ni hashchain P-34 no ratificado. No datos clÃ­nicos/corporativos, secretos ni valores econÃ³micos en audit_event/outbox. Cuerpos de comentario/texto libre solo metadato de campo, sin valores. Campos seguros enumerados pueden guardar before/after escalares validados; desconocidos se rechazan.

## PrecisiÃ³n histÃ³rica: revisiÃ³n explÃ­cita

La fuente especÃ­fica docs/05-MODELO-DATOS.md economic_history prescribe oldValue/newValue numeric sin typmod. Los dominios fuente siguen rate/rateSnapshot numeric(14,4) e importes/costes numeric(14,2), segÃºn ADR-005 y modelo05. Un Ãºnico numeric(14,4) perderÃ­a el rango completo de importes14,2, y14,2 perderÃ­a precisiÃ³n de tarifas. InvestigaciÃ³n /root/ap008 no hallÃ³ typmod histÃ³rico distinto aprobado.

DecisiÃ³n tÃ©cnica dentro del modelo especÃ­fico (fuente del repo prevalece sobre resumen): history numeric exacto sin typmod, con CHECK que limita al conjunto de valores representables por14,4 o14,2 y rechaza NaN/Infinity/exceso de precisiÃ³n/rango. No usar numeric16,4 ni ampliar dominios de negocio. Escritor recibe strings decimales y precisiÃ³n lÃ³gica amount14,2/rate14,4, nunca number/float; no redondear silenciosamente. La historia conserva ambos dominios exactamente. Documentar y verificar extremos reales PostgreSQL. Auditor independiente revisarÃ¡ esta interpretaciÃ³n; no se ratifica polÃ­tica financiera pendiente.

## Archivos e invariantes

contracts: diff audit y outbox mÃ­nimos con validadores puros, sin dependencia externa nueva. database: economic-history schema+migraciÃ³n explÃ­cita, grants app SELECT/INSERT Ãºnicamente, trigger UPDATE/DELETE/TRUNCATE (DELETE solo rolpurga separado como audit_event). Constraints FK/actor/proyecto/currencyEUR y lÃ­mites numÃ©ricos; timestamps de servidor, Ã­ndice de historial. Servicio de escritura recibe transacciÃ³n del mutador; consultas pÃºblicas a travÃ©s de composiciÃ³n server-side autorizada, nunca actor desde JSON.

SQL diff check valida contrato de cambios sin valores econÃ³micos, secretos/cookies ni texto libre; ningÃºn store KV arbitrario. Antes de CHECK se comprobarÃ¡ compatibilidad con datos sintÃ©ticos existentes (diff null). Outbox solo IDs/revisiÃ³n, sin duplicar datos privados. AuditorÃ­a append-only separada de historial monetario; lectores de seguridad no consultan economic_history.

## Pruebas y revisiÃ³n

Unitarias positivas/negativas de sanitizaciÃ³n, validadores de decimal string, payload outbox y errores. PostgreSQL17 real: migraciÃ³n vacÃ­o/upgrade, roles UPDATE/DELETE/TRUNCATE negativos, extremos14,2/14,4 exactos, NaN/Infinity/exceso, FK cruzadas, actorUTC/correlaciÃ³n/revisiÃ³n, atomicidad mutaciÃ³n+audit+history+outbox, rollback sin Ã©xito, financial.read vs audit.read, localrevocation404. Repetir regresiones anteriores y A6 sin debilitar. Lint/typecheck/unit/security/integration/build/Chromium segÃºn superficie; sin UX nueva.

Revisi?n separada del autor (no independiente) verifica seguridad/dominio y resultados antes de PR; revisi?n humana pendiente; commits pequeÃ±os con coautorÃ­a y rutas explÃ­citas. Lock solo enlaces internos si necesarios, sin versiones nuevas. Registrar P-35/P-34 y lÃ­mites reales; no cerrar gate F1 por este ticket.


## Revisi?n del plan y ejecuci?n 2026-12-03

Plan dentro de la autorizaci?n permanente de AGENTS.md; se conserva el diff previo sin atribuirse su autor?a. AP-011a PR #13 fusionada por BilalGates en f929730 (API GitHub verificada). Se completan escritor/lectores, guardas SQL y regresiones, sin dependencias externas nuevas. La revisi?n detecta que audit.read con alcance debe permitir auditor?a sin conceder project.read; se compone can en la misma transacci?n de lectura repetible y se prueba al auditor dedicado. financial.read sigue exigiendo acceso al proyecto. Historial econ?mico exige correspondencia con los campos econ?micos del diff. Alternativa descartada: copiar texto libre/importes en diff o requerir contenido del proyecto al auditor de seguridad.

Entorno anterior sin .env y Docker inicialmente detenido. Instancia aislada asserta-ap012-verify, PostgreSQL17.11, puerto55433, credenciales aleatorias solo en .env ignorado. No modificar contenedor previo ni purgar vol?menes. Sin UI nueva: E2E de regresi?n; futuras rutas/paginaci?n RF-33 y worker permanecen en sus tickets.
