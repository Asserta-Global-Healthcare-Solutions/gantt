# Estado del proyecto — punto de recuperación

> Léelo al iniciar cualquier sesión, comprueba el repositorio (`git status`, `git log`) y continúa desde el último punto verificado. No reinicies la planificación.

| Campo | Valor |
|---|---|
| Actualizado | 2026-12-01 (recuperación verificada; AP-008/AP-016 en curso) |
| Fase | **F0 cerrada técnicamente** (acta, sin firmas corporativas); **F1 en curso** |
| Ticket activo | `AP-008` (PostgreSQL/Drizzle) y `AP-016` (motor calendario), en paralelo |
| Rama de integración | `integration/f1`, sincronizada con `origin/main` tras PR #5; `main` no se modifica |
| Último commit válido | `bc1b58f` en `origin/main` e `integration/f1`, comprobado tras `git fetch origin` el 2026-12-01 |
| Autorización | `AGENTS.md` § «Autorización permanente de ejecución técnica» (mandato 2026-11-30) |
| Límites duros | Sin `force-push`, sin merge a `main` sin revisión humana, sin despliegue, sin credenciales ni tenants reales, sin declarar cumplimiento ENS, sin firmas simuladas |

## Tickets
| Estado | Tickets |
|---|---|
| Completados | F0: `AP-001` (técnico), `AP-002a`, `AP-003`, `AP-004`, `AP-005` (base técnica), `AP-006`. F1: `AP-007` (CI remota verde: `quality`, `supply-chain`, `e2e`) |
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
- `integration/f1` (AP-007): `pnpm lint`, `typecheck`, `test` (17), `build`, `test:e2e` (2, Chromium), `license:check` (347 paquetes), `pnpm audit` (0), SBOM CycloneDX: todos exit 0. **CI en GitHub (`integration/f1` @ `2ba180a`, run 46383370824): `quality`, `supply-chain` (audit, license, SBOM, gitleaks) y `e2e` en `success`.** PostgreSQL en Docker: se valida en `AP-008`.
- Conjunto de dependencias de `AP-007` en directorio temporal: `pnpm audit` 0 vulnerabilidades, `pnpm peers check` limpio.
- Enlaces markdown relativos: 0 rotos.

## Próximas tareas
### Recuperación del 2026-12-01
- Lectura de recuperación y fuentes normativas completada. `git fetch origin`: exit 0; `main` limpio y PR #5 presente; `integration/f1` ya apunta a `bc1b58f` (actualización `--ff-only`: exit 0). Los worktrees AP-008/AP-016 siguen en `2ba180a`, con cambios sin commit preservados, en revisión y terminación paralela; no son evidencia de tickets completados.
- Plan de continuidad: terminar y probar cada ticket en su rama existente; auditar con agente independiente; integrar únicamente commits verificados en `integration/f1`; regenerar allí el lockfile con `pnpm install`; repetir controles combinados y preparar PR para revisión humana. Sin merge a `main` ni despliegue.
- AP-008: revisión del modelo, SQL y privilegios antes de pruebas reales PostgreSQL 17 (vacío/upgrade, seeds idempotentes, constraints positivos/negativos, ST-04/06/13 y A6). AP-016: calendario civil, fixtures de tipo `calendar`, propiedades con oráculo independiente, Node/Chromium y microbenchmark de calendario. El benchmark del motor completo y propiedades de grafos corresponden a AP-018/AP-019/AP-027; siguen pendientes hasta existir esos componentes.
- Entorno: Docker Desktop está iniciado; sandbox deniega acceso al pipe Docker y al lock del almacén pnpm. Se repiten los comandos con ejecución técnica autorizada fuera del sandbox. Los intentos denegados no cuentan como pruebas pasadas ni como fallo funcional del producto.

1. `AP-008` (esquema/BD, `packages/database`) y `AP-016` (motor, `packages/scheduling-engine`) en *worktrees* separados.
2. Después: `AP-009` (con simulador OIDC/Graph), `AP-010`, `AP-011a/b`, `AP-012`, `AP-013`, `AP-014`, `AP-015a`.
3. Consultar la CI tras cada push: `GET https://api.github.com/repos/Asserta-Global-Healthcare-Solutions/gantt/actions/runs` (accesible sin autenticar).

## Recuperación
`git fetch origin`; comprobar `git status`, `git log` y `git worktree list`; continuar en `integration/f1` y los worktrees de los tickets activos. Leer este archivo, `AGENTS.md`, `README.md`, el backlog, el acta/registro/plan de F0 y los requisitos del ticket. No cambiar a la base histórica F0 para continuar F1.
