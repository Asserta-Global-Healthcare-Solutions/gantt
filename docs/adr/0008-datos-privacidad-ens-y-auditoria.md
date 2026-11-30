# ADR-008 · Datos, privacidad, auditoría y operación ENS

| Campo | Valor |
|---|---|
| Estado | **Base técnica aceptada sujeta a auditoría independiente — aprobaciones de Seguridad y DPD PENDIENTES (`P-05`, `P-06`, `P-20`, `P-34`, `P-35`)** |
| Fecha | 2026-11-27 (rev. 2026-11-30) |
| Responsable | Seguridad + DPD (base técnica: Arquitectura / Auditor Principal) |
| Requisitos | `RF-14`, `RF-33`, `RNF-01`, `RNF-02`, `RNF-13` |
| Tickets | `AP-005`, `AP-012`, `AP-051`, `AP-056`, `AP-057` |

## 1. Contexto
Asserta opera en el sector sanitario, pero Asserta Projects gestiona exclusivamente proyectos internos. El sistema debe diseñarse con seguridad y privacidad por defecto, trazabilidad completa y controles alineados con ENS categoría MEDIA y OWASP ASVS 5.0.0, **sin declarar cumplimiento ni certificación ENS**.

## 2. Hipótesis de diseño (pendientes de ratificación organizativa)
- **Categoría ENS objetivo de diseño (`P-05`):** **MEDIA** (RD 311/2022, Anexo II cotejado en [AP-005-03-controles-ens.md](../f0/AP-005-03-controles-ens.md), diferenciando aportación de Aplicación `D`, Parcial `P` y Externa `E`). **No implica cumplimiento ni certificación.**
- **Exclusión clínica (`P-06`):** se excluyen datos clínicos, identificadores de pacientes, documentación sanitaria y motivos médicos de ausencia del alcance ordinario del producto (`DA-08`).

## 3. Decisión técnica consolidada (`AP-005`)
1. **Inventario de activos (`DA-01..19`, `SV-01..12`):** recoge todos los activos de negocio, seguridad y operación, incluyendo `DA-18` (`user_preference` / `user_view_preference`, `RF-34`) y `DA-19` (registros técnicos).
2. **Estándar técnico de verificación:** **OWASP ASVS 5.0.0** (nivel objetivo L2, capítulos exactos `V1..V17`, con `V17 WebRTC` N/A en v1), trazado a 23 casos de prueba de seguridad (`ST-01..ST-23` en [AP-005-05-riesgos-pruebas.md](../f0/AP-005-05-riesgos-pruebas.md)).
3. **Separación entre auditoría de seguridad e historial funcional:**
   - **Auditoría de seguridad (`audit_event`, `DA-10`, `RF-14`):** tabla **append-only** desde el rol ordinario de aplicación (sin `UPDATE` ni `DELETE`; purga aprobada solo con rol separado); registra actor `(tid, oid)` + ID interno, acción, timestamp UTC de servidor, recurso, resultado (`ALLOW`/`DENY`/`ERROR`), `correlationId`, revisión y diff sanitizado (excluye secretos, tokens, cookies, cuerpos de comentarios y **valores económicos**: solo nombre de campo y `economic = true`, de modo que `audit.read` no es una vía de lectura de costes). Acceso restringido por `audit.read` con alcance. Refuerzo propuesto v1: encadenado diario de hashes (`P-34`).
   - **Valores económicos (`P1-8`):** viven solo en `economic_history` (misma transacción, acceso con `financial.read`); el historial funcional los lee de ahí y nunca de `audit_event`.
   - **Historial funcional (`RF-33`, `AP-056`):** vista de cambios por tarea y proyecto proyectada desde `audit_event` para campos no económicos y desde `economic_history` para valores económicos (solo con `financial.read`; sin tabla duplicada inconsistente), accesible con `project.read` y filtrando server-side campos económicos si falta `financial.read` (`AT-20`).
4. **Privacidad, entrada accidental sensible y conservación diferenciada (`P-06`, `P-35`, `R-08`, `R-14`):**
   - Residencia de datos y copias de seguridad en la **Unión Europea**.
   - Controles ante introducción accidental de datos sensibles en texto libre (`R-08`): avisos visibles en UI, catálogos cerrados `reasonCode` en ausencias y procedimiento auditado de borrado/sanitización por incidente (sin falsa promesa de DLP automático en v1).
   - Propuesta de conservación diferenciada (`AP-005-01 §4`, pendiente DPD): planes/líneas base y auditoría (5 años), logs técnicos (90 días activo + 1 año archivo), artefactos de importación/exportación (TTL 24 h), `DA-18` preferencias (vida activa del usuario), anonimización del perfil visible tras baja (`R-14`).
5. **Gates de seguridad separados para piloto y v1 (`CH-14`, `P-20`):**
   - **`AP-057` (P0, F3 — Piloto):** amenaza actualizada, pruebas negativas `ST-01..17/19/20/22/23`, SCA/SBOM/secret scan, 0 hallazgos altos/críticos abiertos.
   - **`AP-051` (P1, F6 — Release v1):** suite completa de seguridad y privacidad, DAST en staging autorizado y verificación de excepciones aprobadas.

## 4. Pendientes corporativos y bloqueo exacto
| Decisión | Responsable | Bloquea |
|---|---|---|
| `P-05` base (confirmar categoría objetivo MEDIA) / `P-05` detalle (cotejo formal `R1..R5` y DdA, `R-13`) | Seguridad | Base: hipótesis MEDIA autorizada (acta D-F0-1); reabre `AP-006` solo si Seguridad la sube a ALTA; detalle: `AP-053` / piloto |
| `P-06` base (exclusión clínica) / `P-35` (plazos conservación, anonimización y sanitización `R-08`) | DPD + Seguridad | Base: congelación de esquema; plazos: `AP-012` / `AP-057` |
| `P-20` (reclasificación de gates piloto `AP-057`/`AP-058`) | Resp. técnico + Seguridad | Planificación F3 |
| `P-34` (encadenado de hashes de auditoría) | Seguridad + IT | Refuerzo en `AP-012` (no bloquea F0/F1 inicial) |
