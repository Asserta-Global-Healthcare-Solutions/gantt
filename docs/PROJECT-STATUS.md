# Estado del proyecto — punto de recuperación

> Léelo al iniciar cualquier sesión, comprueba el repositorio (`git status`, `git log`) y continúa desde el último punto verificado. No reinicies la planificación.

| Campo | Valor |
|---|---|
| Actualizado | 2026-12-01 (AP-008/AP-016 entregados técnicamente; revisión/CI remota pendientes) |
| Fase | **F0 cerrada técnicamente** (acta, sin firmas corporativas); **F1 en curso** |
| Ticket activo | Cierre de evidencia y PR de `AP-008`/`AP-016`; siguiente `AP-009` con simulador aislado |
| Rama de integración | `integration/f1`, sincronizada con `origin/main` tras PR #5; `main` no se modifica |
| Último commit válido | `f850e2d` en `integration/f1` (implementación y evidencia integradas); `origin/main` permanece en `bc1b58f`; comprobar `git log` para documentación posterior |
| Autorización | `AGENTS.md` § «Autorización permanente de ejecución técnica» (mandato 2026-11-30) |
| Límites duros | Sin `force-push`, sin merge a `main` sin revisión humana, sin despliegue, sin credenciales ni tenants reales, sin declarar cumplimiento ENS, sin firmas simuladas |

## Tickets
| Estado | Tickets |
|---|---|
| Completados | F0: `AP-001` (técnico), `AP-002a`, `AP-003`, `AP-004`, `AP-005` (base técnica), `AP-006`. F1: `AP-007` (CI remota verde: `quality`, `supply-chain`, `e2e`) |
| En revisión | `AP-002b` (cierre visual aplazado a `AP-015a`); `AP-008` y `AP-016` (entregados técnicamente, revisión humana y CI remota pendientes) |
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
### Entrega local del 2026-12-01
- Árbol combinado: `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (72 pasados, 102 omitidos del motor aún no implementado), `pnpm build`, `pnpm test:e2e` (2), `pnpm test:isomorphism` (1), `pnpm test:performance` (50 muestras, 20 de calentamiento), `pnpm test:integration` (108/108, PostgreSQL 17.11 real): todos exit 0. `pnpm db:migrate`, `db:seed` dos veces y `db:generate`: exit 0; segunda semilla crea 0 proyectos; generate no cambia esquema.
- Suministro: `pnpm audit --audit-level=low` 0 vulnerabilidades (exit 0), `pnpm license:check` 352 paquetes (exit 0), SBOM CycloneDX 1.7 con 431 componentes (exit 0), gitleaks 8.30.1 Windows (checksum oficial verificado) 36 commits sin secretos (exit 0). Se corrigieron cross-spawn/CVE-2026-137199 y esbuild/GHSA-67mh-4wv8-2f99 con overrides exactos y acotados, sin desactivar controles. Un primer comando SBOM usó un flag inexistente (exit 2); repetición con el comando nativo correcto, exit 0.
- Informes: [AP-008](f0/AP-008-entrega.md), [AP-016](f0/AP-016-entrega.md), [seguimiento AP-007](f0/AP-007-seguimiento-2026-12-01.md). Auditor independiente inicial detectó y verificó por inspección las correcciones de xid/grants y ejecutó 4.500 inversas de calendario + siete zonas inválidas (exit 0). La terminación de tests y revisión final la hizo el coordinador: **revisión separada, no independiente**. Subagentes detenidos por falta de créditos del workspace; sin aprobación final independiente ni humana simulada.
- No se ha eliminado ningún worktree, rama ni volumen previo. Contenedor sintético adicional `asserta-ap008-verify` en 55432; el original en 5432 se conserva. Firma SSH local no disponible: commits técnicos sin firma mediante override por comando, sin modificar configuración ni simular firma.
- Metadatos: el commit documental `0dfe839` de AP-008 omitió por error el trailer de coautoría solicitado. Se conserva sin reescribir historial; la omisión se registra en un commit posterior con el trailer requerido.

### Evidencia histórica (no sustituye la CI de esta entrega)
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

1. Publicar ramas de trabajo y comprobar CI remota de la entrega; PR para revisión humana. Sin merge a `main`. AP-008/AP-016 quedan en revisión, no cerrados por el agente.
2. Continuar `AP-009` (simulador OIDC/Graph aislado, sin bypass en producción), `AP-010`, `AP-011a/b`, `AP-012`, `AP-013`, `AP-014`, `AP-015a`. Las decisiones corporativas pendientes siguen sin ratificar.
3. Consultar la CI tras cada push: `GET https://api.github.com/repos/Asserta-Global-Healthcare-Solutions/gantt/actions/runs` (accesible sin autenticar).

## Recuperación
`git fetch origin`; comprobar `git status`, `git log` y `git worktree list`; continuar en `integration/f1` y los worktrees de los tickets activos. Leer este archivo, `AGENTS.md`, `README.md`, el backlog, el acta/registro/plan de F0 y los requisitos del ticket. No cambiar a la base histórica F0 para continuar F1.
