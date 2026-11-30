# Estado del proyecto — punto de recuperación

> Léelo al iniciar cualquier sesión, comprueba el repositorio (`git status`, `git log`) y continúa desde el último punto verificado. No reinicies la planificación.

| Campo | Valor |
|---|---|
| Actualizado | 2026-11-30 |
| Fase | **F0 → cierre técnico en curso**; F1 por iniciar |
| Ticket activo | Cierre del Gate F0 técnico; siguiente: `AP-007` |
| Rama de integración | `integration/f0` (renombrar/crear `integration/f1` al abrir F1) |
| Último commit válido | Ver `git log -1`; base F0 anterior: `21a3b47` |
| Autorización | `AGENTS.md` § «Autorización permanente de ejecución técnica» (mandato 2026-11-30) |
| Límites duros | Sin `force-push`, sin merge a `main` sin revisión humana, sin despliegue, sin credenciales ni tenants reales, sin declarar cumplimiento ENS, sin firmas simuladas |

## Tickets
| Estado | Tickets |
|---|---|
| Completados (F0) | `AP-001` (técnico), `AP-002a`, `AP-003`, `AP-004`, `AP-005` (base técnica), `AP-006` |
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
- Conjunto de dependencias de `AP-007` en directorio temporal: `pnpm audit` 0 vulnerabilidades, `pnpm peers check` limpio.
- Enlaces markdown relativos: 0 rotos.

## Próximas tareas
1. Auditoría independiente del cierre F0 → corregir → registrar cierre técnico.
2. `AP-007` en `feat/AP-007-monorepo-ci`.
3. `AP-008` (esquema/BD) y `AP-016` (motor) en paralelo en *worktrees* separados.

## Recuperación
`git fetch`; `git checkout integration/f0`; leer este archivo, `AGENTS.md`, `docs/06-BACKLOG.md`, el registro de auditoría y el plan de `AP-007`; ejecutar `npm test` en `poc/engine-oracle`.
