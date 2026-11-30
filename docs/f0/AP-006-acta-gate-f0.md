# Acta propuesta del Gate F0 (fuente única de criterios de bloqueo)

| Campo | Valor |
|---|---|
| Estado | **Cierre técnico autorizado por mandato** (ver §4); **sin firmas corporativas ni humanas simuladas** |
| Fecha de la propuesta | 2026-11-30 |
| Base auditada | `integration/f0` en `d60c44f` (auditoría independiente: **GO WITH CONDITIONS**, 3 hallazgos P0, 10 P1, 11 P2) |
| Alcance | Autorizar el **inicio técnico de F1** (`AP-007` y `AP-008`, solo local y CI, con datos sintéticos). No sustituye aprobaciones de Dirección, IT, Seguridad, DPD ni Finanzas |
| Sustituye | Las listas de bloqueo del Gate F0 dispersas en `AP-001-05`, `AP-001-06`, `AP-005-05 §2`, `07-TESTING-RELEASE` y los `README` (ahora remiten a este documento) |

## 1. Decisiones técnicas autorizadas por el responsable técnico (2026-11-30)
Son **hipótesis de diseño autorizadas para arrancar F1**; cada una conserva su ratificación corporativa pendiente.

| # | Decisión | Ratificación corporativa pendiente (no bloquea `AP-007`/`AP-008`) |
|---|---|---|
| D-F0-1 | ENS categoría **MEDIA** como hipótesis de diseño (sin declarar cumplimiento ni certificación) | `P-05` Seguridad. Si pasa a ALTA se reabre `AP-006` |
| D-F0-2 | **Exclusión de datos clínicos** y de datos identificativos de pacientes | `P-06` DPD + Seguridad |
| D-F0-3 | Alojamiento futuro en **infraestructura europea mediante contenedores**, sin proveedor seleccionado | `P-08` IT + Dirección (bloquea `AP-058`/`AP-053`) |
| D-F0-4 | **PostgreSQL 17** como versión mayor de referencia (desarrollo, CI y producción) | — (técnica) |
| D-F0-5 | **Renderizador Gantt propio virtualizado** (`ADR-002`, `P-38`) | — |
| D-F0-6 | Sistema de diseño **C · Asserta** como referencia oficial | `P-25` recursos corporativos (logo, color, tipografía) |
| D-F0-7 | **Aplazamiento formal** de `P-30` (Safari/Firefox) y `P-31` (NVDA/VoiceOver) a los tickets de interfaz y accesibilidad | Ver §3 |
| D-F0-8 | `AP-002b` puede permanecer pendiente de aprobación visual completa **hasta `AP-015a`** | Cierre visual humano en `AP-015a` |

## 2. Criterio único de bloqueo

### 2.1 Bloquean el Gate F0 (condiciones de esta acta)
| ID | Condición | Estado a 2026-11-30 |
|---|---|---|
| G0-1 | Correcciones de la auditoría aplicadas y verificadas: 3 P0 y los P1 que afectan al inicio de F1 resueltos o aplazados con criterio de aceptación en el backlog; resto registrado en [AP-006-registro-auditoria.md](AP-006-registro-auditoria.md) (24 hallazgos) | Aplicadas; auditoría independiente por subagente (2026-11-30) con condiciones, corregidas en `integration/f0`; **re-verificada el 2026-11-30 por el mismo auditor: sin bloqueantes para el Gate técnico; correcciones obligatorias para `AP-008` aplicadas** |
| G0-2 | Base Git limpia: `integration/f0` contiene `origin/main` sin duplicidades documentales y sin cambios sin commitear | Cumplida en commit local (sin push) |
| G0-3 | Contrato del motor `engine-contract 1.1.1` con los 90 casos de v1.1.0 inalterados más 15 casos nuevos, todos pasando en el oráculo (117/117) | Cumplida; revisión humana de `v111.json` aplazada a `AP-016` |
| G0-4 | Plan formal de `AP-007` y deltas de `AP-008` completos y revisados críticamente | Cumplida (plan ejecutado en `feat/AP-007-monorepo-ci`) |
| G0-5 | Decisiones §1 (D-F0-1..8) registradas como hipótesis autorizadas | Cumplida por mandato del responsable técnico; ratificaciones corporativas siguen pendientes |

### 2.2 No bloquean `AP-007`/`AP-008`, pero bloquean tickets o hitos posteriores
| Decisión pendiente | Responsable | Bloquea | Qué puede avanzar |
|---|---|---|---|
| `P-01`, `P-02` (sponsor, responsable funcional) | Dirección | Cierre formal de `AP-001` (validación funcional del PRD v1.1) y go/no-go de `AP-035`. **Propuesta de esta acta: no bloquean el Gate F0 técnico.** Requiere confirmación expresa | Todo el trabajo técnico F1 con datos sintéticos |
| `P-09`, `P-32`, `P-33`, `P-37` | IT + Seguridad | `AP-009` | `AP-007`, `AP-008`, motor (`AP-016`) |
| `P-15` | Seguridad | `AP-011b` | `AP-011a`, CRUD |
| `P-13` | Dirección + Seguridad | `AP-034` (y `AP-011b` en lo agregado) | — |
| `P-34` | Seguridad + IT | refuerzo de `AP-012` | Auditoría base `DA-10` |
| `P-10`, `P-11`, `P-12` | Finanzas / Recursos | `AP-037`, `AP-040` | Planificación y Gantt |
| `P-21`, `P-22` | IT / Seguridad / propietario Jira | `AP-046`..`AP-049` | Webapp core |
| `P-05` (detalle), `P-06` (plazos), `P-35` | Seguridad, DPD | `AP-053`, `AP-057`, plazos de `AP-012` | Desarrollo |
| `P-07`, `P-36`, `P-08` (proveedor) | IT + Seguridad | `AP-058`, `AP-053` | Desarrollo en local/CI |
| `P-03`, `P-04`, `P-16`, `P-17`, `P-19`, `P-23`, `P-27`, `P-28`, `P-20` | Producto / Finanzas / técnico | Tickets indicados en [AP-001-05](AP-001-05-decisiones-pendientes.md) | — |

### 2.3 Aplazados formalmente (decisión D-F0-7 y D-F0-8)
| Elemento | Antes | Ahora | Evidencia exigida |
|---|---|---|---|
| Cierre visual humano de `AP-002b` | Bloqueaba Gate F0 | Aplazado a **`AP-015a`** | Revisión visual del shell sobre C claro/oscuro |
| `P-30` Safari y Firefox (versiones aprobadas por IT) | Antes del Gate F0 | **`AP-015a`** (shell) y **`AP-052`** (producto) | Capturas y `axe-core` en ambos navegadores |
| `P-31` NVDA y VoiceOver | Antes de cerrar `AP-002b`/F0 | **`AP-022`** (Gantt `treegrid`) y **`AP-052`** (flujos críticos) | Informe de pruebas con lector real |

Mientras estén aplazadas, ningún documento puede afirmar que la accesibilidad con lector de pantalla o la compatibilidad Safari/Firefox están verificadas; solo constan `axe-core` en Chromium (51 cargas, 0 errores en `AP-002b`).

## 3. Efecto de la aprobación
- **Autoriza:** implementar `AP-007` y `AP-008` (y los tickets siguientes con dependencias satisfechas), con datos sintéticos y sin credenciales.
- **No autoriza:** merge a `main` sin revisión humana, entornos corporativos, `AP-009` con tenant real, compras, despliegue ni cambios de alcance. El push normal de ramas de trabajo y los PR están autorizados por `AGENTS.md` v1.2.
- **Reapertura:** cualquier cambio de D-F0-1..3 (categoría ENS, datos clínicos, residencia UE) reabre `AP-006`.

## 4. Firmas
| Rol | Nombre | Fecha | Resultado |
|---|---|---|---|
| Responsable técnico (G0-1..G0-5, D-F0-1..8) | Mandato de ejecución autónoma recibido en sesión el 2026-11-30 (instrucción del responsable técnico; trazado en `AGENTS.md` v1.2 y `docs/PROJECT-STATUS.md`). **No es una firma corporativa** | 2026-11-30 | Cierre técnico autorizado |
| Auditor independiente (verificación de G0-1) | Subagente auditor sin contexto previo (2026-11-30): GO WITH CONDITIONS; condiciones corregidas; re-verificación sin bloqueantes | 2026-11-30 | GO (Gate técnico) |
| Sponsor / responsable funcional (`P-01`/`P-02`) | Pendiente de designación | — | Pendiente (no bloquea este Gate técnico) |
