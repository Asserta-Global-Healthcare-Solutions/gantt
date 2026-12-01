# Estado del proyecto — punto de recuperación

> Léelo al iniciar cualquier sesión, comprueba el repositorio (`git status`, `git log`) y continúa desde el último punto verificado. No reinicies la planificación.

| Campo | Valor |
|---|---|
| Actualizado | 2026-11-30 (cierre técnico de F0 + AP-007) |
| Fase | **F0 cerrada técnicamente** (acta, sin firmas corporativas); **F1 en curso** |
| Ticket activo | `AP-008` (PostgreSQL/Drizzle) y `AP-016` (motor calendario), en paralelo |
| Rama de integración | `integration/f1` (contiene `integration/f0` + `AP-007`); `integration/f0` = base documental de F0 |
| Último commit válido | Ver `git log -1`; base F0 anterior: `21a3b47` |
| Autorización | `AGENTS.md` § «Autorización permanente de ejecución técnica» (mandato 2026-11-30) |
| Límites duros | Sin `force-push`, sin merge a `main` sin revisión humana, sin despliegue, sin credenciales ni tenants reales, sin declarar cumplimiento ENS, sin firmas simuladas |

## Tickets
| Estado | Tickets |
|---|---|
| Completados | F0: `AP-001` (técnico), `AP-002a`, `AP-003`, `AP-004`, `AP-005` (base técnica), `AP-006`. F1: `AP-007` (CI remota aún sin ejecutar) |
| En revisión | `AP-002b` (cierre visual aplazado a `AP-015a`) |
| Pendientes | Resto del backlog (`docs/backlog.csv`, 61 filas) |

## Hallazgos de auditoría
Ver [AP-006-registro-auditoria.md](f0/AP-006-registro-auditoria.md) (24 hallazgos, estados RV/RR/AP/BL) y [acta del Gate F0](f0/AP-006-acta-gate-f0.md).

## Bloqueos externos (no detienen tickets independientes)
| Bloqueo | Responsable | Afecta a |
|---|---|---|
| `P-01`/`P-02` sponsor y responsable funcional | Dirección | Cierre formal de `AP-001`, go/no-go `AP-035` |
| `P-09`, `P-32`, `P-33`, `P-37` (Entra/Graph/sesiones) | IT + Seguridad | `AP-009` con tenant real (se avanza con simulador aislado) |
| `P-15` break-glass | Seguridad | `AP-011b` (parámetros) |
| `P-08` proveedor de hosting, `P-07`/`P-36` RPO/RTO | IT + Seguridad | `AP-058`, `AP-053`, despliegue |
| `P-21`/`P-22` Jira y Teams reales | IT, propietarios | Verificación real de `AP-046..049` (se avanza con mocks) |
| `P-10`/`P-11`/`P-12` política económica | Finanzas | Validación final de `AP-037`, `AP-040` (datos sintéticos) |
| Ratificación ENS/DPD (`P-05`, `P-06`, `P-35`) | Seguridad, DPD | Cierre de controles y piloto real |
| Protección de rama en `main` | IT/propietario del repo | Mitigación `P2-7` |
| Revisión visual `AP-002b`, Safari/Firefox, NVDA/VoiceOver | Responsable técnico / IT | Antes de `AP-015a`, `AP-022`, `AP-052` |

## Decisiones ratificadas (mandato 2026-11-30)
`@asserta/*`; PostgreSQL 17; cookie `__Host-asserta_sid`; enum `ALLOW/DENY/ERROR`; ESLint 9 temporal; Chromium en CI; TypeScript 5.9.3; renderizador propio; C · Asserta; aritmética decimal exacta; contrato del motor 1.1.1; sin `capabilityOverrides`.

## Pruebas ejecutadas (última verificación)
- `poc/engine-oracle`: `npm test` → 117/117 (90 casos 1.1.0 + 15 casos 1.1.1 + 12 propiedades).
- `integration/f1` (AP-007): `pnpm lint`, `typecheck`, `test` (17), `build`, `test:e2e` (2, Chromium), `license:check` (347 paquetes), `pnpm audit` (0), SBOM CycloneDX: todos exit 0. **No verificado:** CI en GitHub; PostgreSQL en Docker (daemon no activo; solo `docker compose config`).
- Conjunto de dependencias de `AP-007` en directorio temporal: `pnpm audit` 0 vulnerabilidades, `pnpm peers check` limpio.
- Enlaces markdown relativos: 0 rotos.

## Próximas tareas
1. `AP-008` (esquema/BD, `packages/database`) y `AP-016` (motor, `packages/scheduling-engine`) en *worktrees* separados.
2. Después: `AP-009` (con simulador OIDC/Graph), `AP-010`, `AP-011a/b`, `AP-012`, `AP-013`, `AP-014`, `AP-015a`.
3. Comprobar la CI de GitHub tras el primer push de ramas de trabajo.

## Recuperación
`git fetch`; `git checkout integration/f0`; leer este archivo, `AGENTS.md`, `docs/06-BACKLOG.md`, el registro de auditoría y el plan de `AP-007`; ejecutar `npm test` en `poc/engine-oracle`.

## Entrega de esta rama (2026-12-01)

AP-008: entregado tecnicamente, en revision humana y CI remota pendiente. 108/108 integracion PostgreSQL 17.11, 29 unitarias/A6; lint/typecheck/generate/migrate/seed: exit 0. Informe: [entrega](f0/AP-008-entrega.md); [cuerpo de PR](f0/AP-008-PR.md). No se cierra la fase ni se fusiona main. Punto central actualizado en integration/f1; esta rama mantiene alcance individual.

Nota de integridad Git: el commit documental 0dfe839 omitio el trailer de coautoria solicitado. Se registra esta correccion en un commit posterior, sin enmendar ni reescribir historial.
