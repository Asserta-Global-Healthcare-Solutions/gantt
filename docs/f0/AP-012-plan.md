# AP-012 — Auditoría, historial económico y outbox: plan crítico

2026-12-02 (revisado 2026-12-03). RF-14/RNF-09/RNF-11, ST-13; ADR-008/010 y modelo05. Base técnica AP-011a PR #13, rama feat/AP-012-audit-outbox. AP-011b break-glass detenido por laguna de concedente y P-15; este ticket es independiente. Sin desplegar ni merge a main.

## Objetivo y límites

Escritor transaccional común de audit_event+outbox, contrato de diff cerrado y sanitizado, economic_history append-only con lectura separada por financial.read. Contexto de actor/correlación del servidor; actor user/job conserva tid+oid y org, system sin usuario inventado. Éxito y outbox solo en misma transacción; DENY/ERROR tras rollback sin copiar excepciones. Snapshot de autorización único de AP-011a; lectura de auditoría exige audit.read, no project.read por sí solo.

No introducir worker pg-boss (AP-031), rutas de historial UI (AP-056), retención/purga automática sin P-35 ni hashchain P-34 no ratificado. No datos clínicos/corporativos, secretos ni valores económicos en audit_event/outbox. Cuerpos de comentario/texto libre solo metadato de campo, sin valores. Campos seguros enumerados pueden guardar before/after escalares validados; desconocidos se rechazan.

## Precisión histórica: revisión explícita

La fuente específica docs/05-MODELO-DATOS.md economic_history prescribe oldValue/newValue numeric sin typmod. Los dominios fuente siguen rate/rateSnapshot numeric(14,4) e importes/costes numeric(14,2), según ADR-005 y modelo05. Un único numeric(14,4) perdería el rango completo de importes14,2, y14,2 perdería precisión de tarifas. Investigación /root/ap008 no halló typmod histórico distinto aprobado.

Decisión técnica dentro del modelo específico (fuente del repo prevalece sobre resumen): history numeric exacto sin typmod, con CHECK que limita al conjunto de valores representables por14,4 o14,2 y rechaza NaN/Infinity/exceso de precisión/rango. No usar numeric16,4 ni ampliar dominios de negocio. Escritor recibe strings decimales y precisión lógica amount14,2/rate14,4, nunca number/float; no redondear silenciosamente. La historia conserva ambos dominios exactamente. Documentar y verificar extremos reales PostgreSQL. Auditor independiente revisará esta interpretación; no se ratifica política financiera pendiente.

## Archivos e invariantes

contracts: diff audit y outbox mínimos con validadores puros, sin dependencia externa nueva. database: economic-history schema+migración explícita, grants app SELECT/INSERT únicamente, trigger UPDATE/DELETE/TRUNCATE (DELETE solo rolpurga separado como audit_event). Constraints FK/actor/proyecto/currencyEUR y límites numéricos; timestamps de servidor, índice de historial. Servicio de escritura recibe transacción del mutador; consultas públicas a través de composición server-side autorizada, nunca actor desde JSON.

SQL diff check valida contrato de cambios sin valores económicos, secretos/cookies ni texto libre; ningún store KV arbitrario. Antes de CHECK se comprobará compatibilidad con datos sintéticos existentes (diff null). Outbox solo IDs/revisión, sin duplicar datos privados. Auditoría append-only separada de historial monetario; lectores de seguridad no consultan economic_history.

## Pruebas y revisión

Unitarias positivas/negativas de sanitización, validadores de decimal string, payload outbox y errores. PostgreSQL17 real: migración vacío/upgrade, roles UPDATE/DELETE/TRUNCATE negativos, extremos14,2/14,4 exactos, NaN/Infinity/exceso, FK cruzadas, actorUTC/correlación/revisión, atomicidad mutación+audit+history+outbox, rollback sin éxito, financial.read vs audit.read, localrevocation404. Repetir regresiones anteriores y A6 sin debilitar. Lint/typecheck/unit/security/integration/build/Chromium según superficie; sin UX nueva.

Revisión separada del autor (no independiente) verifica seguridad/dominio y resultados antes de PR; revisión humana pendiente; commits pequeños con coautoría y rutas explícitas. Lock solo enlaces internos si necesarios, sin versiones nuevas. Registrar P-35/P-34 y límites reales; no cerrar gate F1 por este ticket.


## Revisión del plan y ejecución 2026-12-03

Plan dentro de la autorización permanente de AGENTS.md; se conserva el diff previo sin atribuirse su autoría. AP-011a PR #13 fusionada por BilalGates en f929730 (API GitHub verificada). Se completan escritor/lectores, guardas SQL y regresiones, sin dependencias externas nuevas. La revisión detecta que audit.read con alcance debe permitir auditoría sin conceder project.read; se compone can en la misma transacción de lectura repetible y se prueba al auditor dedicado. financial.read sigue exigiendo acceso al proyecto. Historial económico exige correspondencia con los campos económicos del diff. Alternativa descartada: copiar texto libre/importes en diff o requerir contenido del proyecto al auditor de seguridad.

Entorno anterior sin .env y Docker inicialmente detenido. Instancia aislada asserta-ap012-verify, PostgreSQL 17.11, puerto 55433, credenciales aleatorias solo en .env ignorado. No modificar contenedor previo ni purgar volúmenes. Sin UI nueva: E2E de regresión; futuras rutas/paginación RF-33 y worker permanecen en sus tickets. Revisión separada del autor, no independiente; revisión humana en PR pendiente.
