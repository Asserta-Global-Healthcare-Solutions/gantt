# Registro de correcciones y hallazgos de la auditoría de `d60c44f`

| Campo | Valor |
|---|---|
| Fecha | 2026-11-30 |
| Auditoría | Independiente sobre `integration/f0` en `d60c44f`: **GO WITH CONDITIONS** (3 P0, 10 P1, 11 P2) |
| **Limitación** | **El informe original no está en el repositorio ni se facilitó a esta sesión.** Los hallazgos se reconstruyen a partir de las correcciones solicitadas por el responsable técnico y de la verificación directa de los documentos. Los IDs de este registro son propios (`AUD-xx`); **deben cotejarse con los IDs `P0-n`/`P1-n`/`P2-n` del auditor** antes de dar por cerrada la condición `G0-1` del [acta](AP-006-acta-gate-f0.md) |

## 1. Resueltos en esta rama

| ID | Prioridad probable | Hallazgo verificado | Corrección | Evidencia |
|---|---|---|---|---|
| AUD-01 | P0 | Cinco definiciones distintas de qué bloquea el Gate F0 (`AP-001-05`, `AP-001-06`, `AP-005-05 §2.A`, `07-TESTING`, `README`) | Criterio único en [AP-006-acta-gate-f0.md](AP-006-acta-gate-f0.md); los demás documentos remiten a él | `grep "Gate F0"` en `docs/` |
| AUD-02 | P0 | Escalada de privilegios por membresía: `project_member` sin `addedBy` ni `CHECK` de autoasignación, `membership.manage` sin tope de rol y `capabilityOverrides` sin semántica (podía conceder `financial.*`, `audit.read`, `project.export`) | `EP-12`; `addedBy` + `CHECK (userId <> addedBy OR role = 'owner')`; roles asignables ≤ al propio; `capabilityOverrides` solo `{ "deny": [...] }`; extensión de `ST-04` y `ST-06`; criterios de `AP-008`, `AP-011a`, `AP-011b`, `AP-013` | `05 §1-2`, `ADR-004 §3`, `AP-005-02`, `AP-005-05` |
| AUD-03 | P0 | Base Git: `origin/main` incorporó las versiones previas de `AP-005` mezcladas con las corregidas (filas duplicadas, numeración obsoleta `P-29..P-36`); `integration/f0` no contenía `main` | Merge `7ae77a3` con árbol idéntico a `d60c44f` (todo lo exclusivo de `main` estaba superado); BOM de `backlog.csv` restaurado | `git rev-list --left-right --count origin/main...HEAD` → `0 N` |
| AUD-04 | P1 | PostgreSQL `16/17` ambiguo (docs y plan con `postgres:16-alpine`) | PostgreSQL **17** en `03`, `05`, `ADR-001`, `ADR-010` y plan | `grep "16/17"` → 0 (fuera de este registro) |
| AUD-05 | P1 | Cookie `__Host-sid` (`AP-005-02`) frente a `__Host-asserta_sid` (`03`, `ADR-004`) | Nombre único `__Host-asserta_sid` | `grep "__Host-sid"` → 0 (fuera de este registro) |
| AUD-06 | P1 | Resultado de auditoría sin enum en `RF-14` ni en `AP-005-02` (`éxito/fallo`) | `ALLOW`/`DENY`/`ERROR` en `RF-14`, `AP-005-02`; `CHECK`/enum en `AP-008` | `05 §1` |
| AUD-07 | P1 | Versiones del `ADR-001` sin verificar frente a la política de madurez: `pnpm 12.23.0` (7 días), `vitest 5.1.2`, `pg-boss 12.40.0`, `fast-check 4.11.0` incumplían los 14 días; `typescript 5.8.3` obsoleto | Tabla de `ADR-001` rehecha con versiones exactas y fechas del registro npm | Plan `AP-007 §2` |
| AUD-08 | P1 | Vulnerabilidad `GHSA-g3hv-75wg-m249` (`minimatch`) en la cadena de `typescript-eslint 8.72.2`/`eslint-plugin-boundaries` | `typescript-eslint 8.73.0` (excepción CVE) y sustitución de `eslint-plugin-boundaries` por tests de arquitectura propios; `pnpm audit` → 0 vulnerabilidades | Plan `AP-007 §2` |
| AUD-09 | P1 | Licencias no contempladas: `BlueOak-1.0.0`, `CC0-1.0`, `Python-2.0`, `OFL-1.1`, `MPL-2.0` | Allowlist ampliada en `ADR-001`; `MPL`/`LGPL` con registro en `THIRD_PARTY_NOTICES.md` | `ADR-001 §3.4` |
| AUD-10 | P1 | `engine-contract 1.1.0`: cuatro inconsistencias (estados, fechas reales mostradas, hitos, progreso) | `engine-contract 1.1.1` (`AP-004 §4.1, §9, §16`), 3 códigos de validación nuevos y 15 casos; sin cambios matemáticos | `npm test` → 117/117 |
| AUD-11 | P2 | Aplazamiento de `P-30`/`P-31` sin registro; `AP-002b` bloqueaba el Gate F0 | Registrado en el acta (D-F0-7, D-F0-8), `AP-001-05`, `AP-002b`, `AP-015a`, `AP-022`, `AP-052` | Acta §2.3 |
| AUD-12 | P2 | Enlaces `file:///c:/repositorios/...` absolutos en `ADR-002/003/008/009` | Enlaces relativos | `grep "file:///"` → 0 (fuera de este registro) |
| AUD-13 | P2 | `README` y `docs/f0/README` con estados y recuentos antiguos (90 casos, `1.1.0`) | Actualizados | — |

## 2. Registrados con ticket y condición de bloqueo

| ID | Hallazgo / riesgo | Ticket | Condición de bloqueo |
|---|---|---|---|
| AUD-14 | `eslint 9.39.5` figura como *deprecated*; `eslint 10` incompatible con `eslint-config-next 16.4.6` | `AP-007` | No bloquea; revisar cuando `eslint-config-next` admita `eslint 10` |
| AUD-15 | La imagen `postgres:17.11-alpine3.24` debe fijarse por digest; no se resolvió el digest ni se descargó la imagen | `AP-007` / `AP-008` | Criterio de aceptación de `AP-007` (digest registrado) |
| AUD-16 | `pnpm sbom` y `pnpm licenses` se probaron con `pnpm 12.6.0`, no con `12.21.0` | `AP-007` | Verificar al fijar `packageManager` |
| AUD-17 | 15 casos `v111.json` sin `reviewedBy` y escritos por el mismo agente que el oráculo; `PR-12` e `inputHash` sin verificar | `AP-016` | Revisión humana de los 105 casos antes de cerrar `AP-016` |
| AUD-18 | Verificación de Safari/Firefox y de NVDA/VoiceOver (`P-30`/`P-31`) | `AP-015a`, `AP-022`, `AP-052` | No se puede afirmar compatibilidad ni accesibilidad con lector hasta entonces |
| AUD-19 | `@axe-core/playwright` (`MPL-2.0`) excluido de `AP-007` | `AP-015a` | Alta con registro de licencia cuando haya UI |
| AUD-20 | `@img/sharp-win32-x64` resuelve a `0.35.6` (el `ADR-001` citaba `0.35.5`) | `AP-007` | `license:check` y `THIRD_PARTY_NOTICES.md` con la versión resuelta |
| AUD-21 | Hallazgos P1 (10) y P2 (11) del auditor no enumerados en esta sesión: solo constan AUD-01..AUD-13 | Gate F0 | **Bloquea G0-1** hasta cotejar con el informe original |
| AUD-22 | `P-01`/`P-02` (sponsor y responsable funcional) sin designar | `AP-001`, `AP-035` | Cierre formal de `AP-001`; no bloquea `AP-007`/`AP-008` (propuesta, requiere confirmación) |
