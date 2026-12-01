# Estado del proyecto — punto de recuperación

> Léelo al iniciar cualquier sesión, comprueba el repositorio (`git status`, `git log`) y continúa desde el último punto verificado. No reinicies la planificación.

| Campo | Valor |
|---|---|
| Actualizado | 2026-12-01 (AP-008/AP-016 entregados; CI completa verde en 9f9a76f; AP-009.1 en curso) |
| Fase | **F0 cerrada técnicamente** (acta, sin firmas corporativas); **F1 en curso** |
| Ticket activo | `AP-009` en curso: núcleo y persistencia de sesiones probados; falta OIDC/Graph/simulador. `AP-008`/`AP-016` en revisión humana |
| Rama de integración | `integration/f1`, sincronizada con `origin/main` tras PR #5; `main` no se modifica |
| Último commit válido | `9f9a76f` en `integration/f1` (cuatro jobs verdes); `origin/main` permanece en `bc1b58f`; AP-009 separado en `d485ccf` y commits posteriores |
| Autorización | `AGENTS.md` § «Autorización permanente de ejecución técnica» (mandato 2026-11-30) |
| Límites duros | Sin `force-push`, sin merge a `main` sin revisión humana, sin despliegue, sin credenciales ni tenants reales, sin declarar cumplimiento ENS, sin firmas simuladas |

## Tickets
| Estado | Tickets |
|---|---|
| Completados | F0: `AP-001` (técnico), `AP-002a`, `AP-003`, `AP-004`, `AP-005` (base técnica), `AP-006`. F1: `AP-007` (CI remota verde: `quality`, `supply-chain`, `e2e`) |
| En revisión | `AP-002b` (cierre visual aplazado a `AP-015a`); `AP-008` y `AP-016` (entregados técnicamente; CI de integración verde, revisión humana pendiente) |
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
- Corrección de evidencia de licencias: los 352 paquetes del modo anterior eran solo de la raíz, no todos los workspaces. `license:check` ahora usa `--recursive --include-workspace-root`: **415 paquetes/13 licencias en integración**, exit 0; **418 en AP-009**, exit 0. La primera CI recursiva (`edd896e`, run 46642042971) falló en Linux; se explicitaron los avisos LGPL de `@img/sharp-libvips-linux-x64`/`linuxmusl-x64`, licencia contrastada en npm oficial, sin eximir paquetes ni relajar reglas. **CI `9f9a76f`, [run 46643189704](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/46643189704): quality/database/supply-chain/e2e todos success.** [Detalle](f0/AP-007-seguimiento-2026-12-01.md).
- **CI remota `integration/f1 @ 8ae1039`: [run 46639386624](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/actions/runs/46639386624), `quality`, `database`, `supply-chain` y `e2e` en success.** Incluye PostgreSQL real, isomorfía y artefacto de microbenchmark. Consultado por API pública; el primer resultado cacheado mostraba aún in_progress, comprobación sin caché confirmó completed/success.
- Push normal (exit 0) de `integration/f1`, `feat/AP-008-postgres-drizzle` y `feat/AP-016-motor-calendario`. No hay GH_TOKEN/GITHUB_TOKEN ni gh; **PR no creados automáticamente**: [abrir AP-008](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/compare/main...feat/AP-008-postgres-drizzle?expand=1), [abrir AP-016](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/compare/main...feat/AP-016-motor-calendario?expand=1). Cuerpos listos en [AP-008-PR](f0/AP-008-PR.md) y [AP-016-PR](f0/AP-016-PR.md). No se invocó el gestor de credenciales para extraer tokens.
- Cobertura v8 real del calendario: `pnpm exec vitest run --coverage --coverage.include='packages/scheduling-engine/src/**/*.ts' --coverage.exclude='**/*.test.ts'` → exit 0; ramas **95,45 % (147/154)**, líneas 97,93 %. Mide el calendario implementado, no el motor completo. Gitleaks repetido tras commits finales: **47 commits, 0 secretos, exit 0**.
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

1. Ramas publicadas y CI de implementación verde. Apertura humana de PR mediante los enlaces compare anteriores (sin token para API de PR); sin merge a `main`. AP-008/AP-016 quedan en revisión, no cerrados por el agente.
2. Continuar `AP-009` (simulador OIDC/Graph aislado, sin bypass en producción), `AP-010`, `AP-011a/b`, `AP-012`, `AP-013`, `AP-014`, `AP-015a`. Las decisiones corporativas pendientes siguen sin ratificar.
3. Consultar la CI tras cada push: `GET https://api.github.com/repos/Asserta-Global-Healthcare-Solutions/gantt/actions/runs` (accesible sin autenticar).

### Preparación de AP-009
- Worktree creado en `C:/repositorios/gantt/wt/ap009`, rama `feat/AP-009-oidc-sessions`, desde `integration/f1 @ 8ae1039`, sin cambios de implementación ni dependencias instaladas.
- Registro npm oficial comprobado: openid-client 6.9.1 se publicó **2026-11-20T12:26:33.695Z**, por lo que a 2026-12-01 no cumple 14 días (sin excepción CVE identificada). **No instalarlo saltándose la política**. 6.9.0 se publicó 2026-11-13T17:33:20.137Z y sí cumple madurez; validar audit/compatibilidad antes de fijarlo en el plan del ticket, documentando la corrección del inventario previo. Misma biblioteca/stack, sin aprobación corporativa implícita. Fuentes: [6.9.0](https://github.com/panva/openid-client/releases/tag/v6.9.0), [6.9.1](https://github.com/panva/openid-client/releases/tag/v6.9.1).
- Pendientes obligatorios antes de editar AP-009: plan crítico por subtareas del ticket L; política P-37 sin ratificar (no inventar el comportamiento de producción), sesiones opacas y Graph con reloj inyectable y simulador aislado, sin bypass utilizable en producción. No se ha usado tenant ni credenciales reales.

### Avance AP-009.1 (2026-12-01, rama separada)
- Plan crítico en `docs/f0/AP-009-plan.md` del worktree AP-009. openid-client **6.9.0** instalado con versión exacta: 6.9.1 no cumple madurez; audit 0 y control recursivo de 418 licencias/paquetes sin incidencias (exit 0).
- Núcleo de sesiones opacas y CSRF en `apps/web/server/auth/session.ts`: 256 bits, solo hash, cookie __Host estricta, rotación, límites configurados de inactividad/absoluto, revocación masiva, usuario activo y rechazo de revocación concurrente. Reloj inyectable y puerto de persistencia explícito. **23 pruebas nuevas pasadas; batería 95 pasados / 102 omitidos; typecheck y lint exit 0.** El primer typecheck falló porque el add filtrado solo había enlazado web; instalación completa congelada y repetición exit 0.
- Repositorio PostgreSQL implementado en commit `d485ccf`: rotación/revocación con auditoría y outbox en la misma transacción; solo hash, usuario activo, touch monotónico que no resucita sesiones. **114/114 integración PostgreSQL 17 real**, incluidas seis pruebas nuevas de sesiones y rollback si falla auditoría; lint/typecheck exit 0. Rama `feat/AP-009-oidc-sessions` publicada con commits pequeños; no se ha integrado en F1.
- **AP-009 no terminado ni integrado.** Falta estado OIDC de un uso, adaptadores/handlers OIDC/Graph, simulador HTTP y ST-02/03 completos. No existe ruta de login, bypass ni configuración mock utilizable en producción. No dar por verificadas E2E de autenticación ni políticas corporativas P-37. El almacenamiento en memoria existe únicamente dentro de pruebas.

## Recuperación
`git fetch origin`; comprobar `git status`, `git log` y `git worktree list`; continuar en `integration/f1` y los worktrees de los tickets activos. Leer este archivo, `AGENTS.md`, `README.md`, el backlog, el acta/registro/plan de F0 y los requisitos del ticket. No cambiar a la base histórica F0 para continuar F1.
