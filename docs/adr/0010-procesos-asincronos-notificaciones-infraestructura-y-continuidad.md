# ADR-010 · Procesos asíncronos, notificaciones, infraestructura, rendimiento y continuidad

| Campo | Valor |
|---|---|
| Estado | **Propuesta técnica — hosting, SSE y RPO/RTO definitivos pendientes de IT y Seguridad (`P-03`, `P-07`, `P-08`, `P-36`)** |
| Fecha | 2026-11-27 (rev. 2026-11-30) |
| Responsable | IT + Arquitectura + Seguridad (`P-03`, `P-07`, `P-08`, `P-36`) |
| Requisitos | `RF-26`, `RF-30`, `RNF-03`, `RNF-04`, `RNF-05`, `RNF-06`, `RNF-09`, `RNF-14` |
| Tickets | `AP-012`, `AP-029`, `AP-031`, `AP-032`, `AP-050`, `AP-052`, `AP-053`, `AP-058` |

## 1. Contexto
El sistema ejecuta tareas fuera del ciclo HTTP (notificaciones in-app, Teams Workflows, sincronización Jira, staging de importación y generación PDF/PNG/XLSX) y debe invalidar vistas concurrentes sin introducir microservicios ni Redis en v1, cumpliendo SLO medibles y objetivos de continuidad.

## 2. Opciones evaluadas para cola persistente en PostgreSQL (`AP-031`)
| Opción | Versión / Licencia | Ventajas | Riesgos / notas |
|---|---|---|---|
| **`pg-boss` (recomendada)** | `12.40.0` (MIT; fijar versión con ≥14 días en `AP-031`) | Cola 100% PostgreSQL (`SKIP LOCKED`), cron nativo (útil para polling Jira 15 min y purga TTL 24 h), reintentos con backoff/jitter, expiración/leases, singleton/dedupe key y DLQ | Esquema propio `pgboss` en PostgreSQL (separar permisos y migraciones) |
| `graphile-worker` | `0.18.0` (MIT) | Alto rendimiento, SQL puro muy maduro | Menor ergonomía nativa de DLQ y gestión administrativa de jobs |

## 3. Decisión técnica propuesta
1. **Outbox transaccional + worker separado (`apps/worker`):**
   - Toda mutación de negocio escribe su `outbox_event` en la **misma transacción PostgreSQL** que el cambio de plan/entidad y `audit_event` (rollback sin eventos fantasma, `ST-13`).
   - `apps/worker` procesa trabajos con `pg-boss` (MIT), leases recuperables ante caída, deduplicación por `(eventId, channel, recipient)`, reintento exponencial con jitter, DLQ con redrive manual auditado y **revalidación obligatoria de autorización vigente** al ejecutar cada job (`ST-07`). No se promete entrega *exactly-once*, sino *at-least-once* con idempotencia verificada.
2. **Notificaciones e invalidación de vistas en tiempo real (`AP-029`, `AP-032`):**
   - Bandeja in-app persistida en PostgreSQL con deduplicación lógica, marcado leído/no leído, preferencias de canal y filtrado por permisos vigentes (sin fuga al revocar acceso, `AT-11`).
   - Invalidación de vistas (Gantt, Tabla, Kanban) mediante **SSE autorizado** (`GET /api/v1/projects/:id/events`) emitiendo únicamente IDs/revisión (cero campos sensibles) con reautorización periódica y cierre inmediato ante revocación (`ST-07`), más **fallback automático a polling cada 15–30 s** si el proxy corporativo (`P-08`) restringe conexiones largas SSE. Al reconectar, siempre recupera el snapshot vigente (`AT-06`).
3. **Observabilidad (`RNF-09`, `AP-050`):**
   - Logging JSON estructurado con `pino` (`10.4.0`, MIT), `correlationId` propagado extremo a extremo y redacción automática de cabeceras `Authorization`/`Cookie`, tokens y textos sensibles (`ST-20`).
   - Sondas `/healthz` y `/readyz`, métricas de latencia p50/p95/p99, tasa 5xx, profundidad de cola/DLQ, fallos de login, backups y `preview_mismatch`.
4. **Infraestructura, despliegue y continuidad (`P-07`, `P-08`, `P-36`, `AP-058`, `AP-053`):**
   - **Desarrollo local:** Docker Compose con PostgreSQL 17, semillas sintéticas y simuladores locales de OIDC/Teams/Jira.
   - **Preproducción y producción (`P-08`):** infraestructura en **región UE mediante contenedores** (hipótesis autorizada, acta D-F0-3); proveedor y modelo de operación pendientes de IT; entornos aislados, BD no pública, TLS 1.2+, cabeceras estrictas (`CSP`, `HSTS`, `frame-ancestors 'none'`, `ST-19`), egress restringido y gestor de secretos corporativo.
   - **Objetivos provisionales de continuidad (`AP-005 04`, pendientes IT + Seguridad):** **RPO ≤ 4 h**, **RTO ≤ 8 h**, backups automáticos cifrados en ubicación separada UE con credenciales distintas a la app, **PITR de PostgreSQL** (WAL continuo) cuando la infraestructura lo soporte y **pruebas trimestrales de restauración** con acta de evidencias (conteos, constraints, revisiones, `inputHash`, tiempos medidos y revisión de grants revocados en la ventana RPO, `ST-21`, `AT-17`).
5. **Objetivos de rendimiento (`RNF-03`, `P-03`, `AP-052`):**
   - Dataset de referencia: 50 proyectos, 10.000 tareas totales, 1.000 tareas y 2.000 vínculos por proyecto, 50 recursos, 20 usuarios concurrentes.
   - SLO objetivo: API lectura p95 ≤ 500 ms; replanificación servidor p95 ≤ 2 s; primera vista Gantt p95 ≤ 3 s; scroll ≥ 45 fps; motor cliente p95 ≤ 50 ms; drag preview end-to-end p95 ≤ 100 ms (`ADR-002`).

## 4. Pendientes corporativos y bloqueo exacto
| Decisión | Responsable | Impacto | Bloquea |
|---|---|---|---|
| `P-08` (hosting UE, proxy/SSE, presupuesto, gestor de secretos) | IT + Dirección | Despliegue staging/piloto y SSE | `AP-058` (piloto), `AP-053` (v1), `AP-029` (SSE vs polling); **no bloquea `AP-007`/`AP-008`** |
| `P-07` / `P-36` (RPO ≤ 4 h, RTO ≤ 8 h, PITR, ensayos trimestrales) | IT + Seguridad | Runbook y arquitectura backup | `AP-058` (piloto), `AP-053` (v1) |
| `P-03` (confirmación concurrencia y tamaño máximo real) | Producto + IT | Umbrales finales de carga | `AP-052` (F6) |
