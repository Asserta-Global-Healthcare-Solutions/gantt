# AGENTS.md — Asserta Projects (v1.2)

## Misión y autoridad
Implementar la webapp según la especificación consolidada v1.1 (`docs/01..08`), el contrato normativo del motor (`engine-contract 1.1.1`, `docs/f0/AP-004-contrato-motor.md`), el sistema de diseño oficial **C · Asserta** (`docs/f0/AP-002a-sistema-diseno-c.md`) y los ADR consolidados (`docs/adr/0001..0010`). Fuente de verdad: decisiones aprobadas y `RF-01..34` / `RNF-01..14`; si se contradicen, detener ese ticket y elevar pregunta al responsable, no inventar. Las decisiones corporativas pendientes (`docs/f0/AP-001-05-decisiones-pendientes.md`) nunca se dan por aprobadas. Ningún agente autoriza merge a `main`, producción, cambios de alcance, permisos o compras por sí mismo; el push de ramas de trabajo y la ejecución técnica ordinaria están autorizados por la sección «Autorización permanente de ejecución técnica».

## Flujo obligatorio por ticket (Plan Mode)
1. Leer `README.md`, `AGENTS.md`, `RF`/`RNF` y `ADR` que correspondan al ticket `AP-xxx`; cargar solo los archivos necesarios. Comprobar `git status`, rama, dependencias y tests previos. No asumir que commits de otros agentes son tuyos.
2. Preparar y revisar críticamente el plan antes de editar: objetivo, requisitos, archivos previstos, invariantes, riesgos, alternativas, pruebas y fuera de alcance. Si el plan respeta especificación, arquitectura y alcance aprobados, **se ejecuta sin esperar aprobación humana** (autorización permanente); si no, se registra la cuestión y se continúa con tickets independientes. No ejecutar cambios destructivos.
3. Implementar diff mínimo en rama `feat/AP-xxx-slug` o `fix/AP-xxx-slug`; evitar refactor general, cambios de stack, versiones o lockfile ajenos. Si aparece necesidad de ampliar el alcance funcional, detener ese ticket, registrar la cuestión y continuar con otros. No revertir cambios ajenos ni usar force-push.
4. Ejecutar pruebas focalizadas, lint/typecheck, integración si toca DB, E2E si cambia UX, pruebas negativas si toca autorización. Reportar comandos reales, exit codes, tests pasados/fallidos/no ejecutados. Nunca inventar evidencia o cobertura.
5. Revisar diff contra criterios; auditor (agente independiente cuando existan subagentes; si no, revisión separada **sin presentarla como independiente**) verifica seguridad, dominio y regresión. PR con descripción, IDs RF/RNF, pruebas, migración/rollback, capturas si UI y riesgos residuales. Merge a `main` solo con revisión humana; ningún despliegue sin autorización.
6. Actualizar docs, ADR si aprobado, trazabilidad y backlog; cerrar ticket solo cuando criterios verificados. Mantener datos y logs sintéticos.

## Autorización permanente de ejecución técnica (2026-11-30)
Mandato del responsable técnico (traza: commit que introduce esta sección; estado en `docs/PROJECT-STATUS.md`). Constituye la aprobación anticipada de los planes que respeten especificación, arquitectura y alcance aprobados.
- **Ciclo por ticket sin pausas de aprobación:** analizar → planificar → revisar el plan → ejecutar → probar → corregir → auditar → documentar y commit → siguiente ticket disponible. Avance automático entre fases técnicas cuando sus controles estén superados.
- **Autorizado:** modificar el repo, crear apps/paquetes, instalar dependencias justificadas y verificadas (madurez ≥ 14 días, licencia, vulnerabilidades), usar Docker y bases locales con datos sintéticos, migraciones de desarrollo, subagentes y *worktrees*, commits locales, integrar ramas verificadas en la rama de integración, **push normal de ramas de trabajo** al repositorio corporativo, crear PR para revisión, CI/CD del proyecto, correcciones y ajustes de documentación/backlog para resolver inconsistencias.
- **No autorizado:** `force-push`, reescribir o borrar historial, sobrescribir trabajo ajeno, borrar ramas con trabajo no integrado, **merge a `main` sin revisión humana**, servicios o licencias de pago, credenciales corporativas, modificar el tenant real de Entra ID, Teams, Jira o Microsoft 365, enviar datos corporativos a servicios externos no aprobados, **desplegar en producción**, alterar materialmente el alcance, aprobar en nombre de Dirección, Seguridad, IT, Finanzas o DPD, **declarar cumplimiento o certificación ENS**, simular firmas o aprobaciones corporativas.
- **Bloqueos externos:** se registran en `docs/PROJECT-STATUS.md` y se continúa con tickets independientes. Solo se pide intervención humana cuando es imprescindible, agrupando las cuestiones.
- **Integridad de evidencia:** no inventar resultados; no exigir comandos de fases inexistentes ni simular su éxito; un hallazgo solo se marca «resuelto» si está verificado, distinguiendo resuelto y verificado / resuelto pendiente de revisión / aplazado a ticket / bloqueante.
- **Persistencia de contexto:** `docs/PROJECT-STATUS.md` es el punto de recuperación; al iniciar sesión se lee, se comprueba el repositorio y se continúa desde el último punto verificado.

## Reglas no negociables
- **Motor y arquitectura (`ADR-001..003`):** motor de planificación puro, determinista e isomórfico sin `Temporal`, Node ni DOM; backend autoridad única (`preview_mismatch = 0`). Todas las mutaciones pasan por `/api/v1` (prohibido mutar mediante Server Actions). Renderizador Gantt propio virtualizado (`ADR-002`); prohibidas bibliotecas Gantt comerciales/PRO. No duplicar fórmulas en React ni derivar por conveniencia desde fechas UTC. No usar `float` para dinero; no inventar tarifas; no sobrescribir esfuerzo estimado; no perder esfuerzo ni historial. Rechazar dependencias circulares y fechas incoherentes; respetar política de conflictos reconocidos (`D-08`).
- **Identidad, sesiones y autorización (`ADR-004`, `ADR-008`):** autorización server-side en toda consulta, mutación, export, descarga, SSE y job. Deny-by-default con alcance `org`/`team`/`project`, sin autoasignación (`CHECK` + servicio), separación `platform.admin` ≠ contenido, `404` en proyectos inaccesibles y permisos de campos económicos. No usar email como identidad ni roles solo UI. **No confiar en CAE** para revocar sesiones propias: sesiones opacas revocables en PostgreSQL con invalidación masiva. Aislamiento estricto por `userId` en `user_preference` / `user_view_preference` (`RF-34`, esquema versionado sin almacén KV arbitrario). Secretos fuera del repo, logs, mensajes y fixtures; no compartir tokens o datos sensibles con modelos. Nunca desactivar validación por arreglar test.
- **Privacidad e integraciones (`ADR-006..008`):** no introducir datos clínicos, pacientes, motivos médicos, información de terceros ni reales sin autorización. No enviar planes a servicios externos no aprobados (render PDF/PNG siempre local en worker). No ampliar scopes de Graph/Jira sin ADR y consentimiento de IT. Prohibido Teams `Anyone` sin aceptación expresa de IT+Seguridad. Jira estrictamente solo lectura (`linkOnly` por defecto).
- **Integridad y resiliencia (`ADR-009`, `ADR-010`):** cambios de plan, auditoría append-only (`DA-10`) y outbox en la misma transacción. Conflictos de revisión visibles (`409`), importación atómica en staging sin macros/fórmulas, snapshots inmutables, reintentos idempotentes con DLQ. No ignorar errores ni fallos de integraciones.
- **Dependencias y licencias (`ADR-001`):** no añadir paquetes sin comprobar versión exacta, soporte, madurez (≥ 14 días salvo CVE), licencia directa y transitiva (bloquear GPL/AGPL/comercial; documentar obligaciones LGPL como `@img/sharp`). No cambiar dependencias por defecto en cada ticket. No implementar IA, SaaS, portal externo o escritura Jira en v1.
- **UX y ENS (`ADR-008`, `ADR-009`):** UI propia exclusivamente sobre **C · Asserta** (`docs/f0/AP-002a-sistema-diseno-c.md`, prohibido rediseñar sin autorización), accesible WCAG 2.2 AA, sin copiar assets ni CDN externos; mantener coherencia entre las 17 vistas. **No declarar cumplimiento ni certificación ENS** por implementar controles.

## Roles de agentes
- **PM/enrutador:** divide tickets, comprueba precedencias y gates; no modifica código ni aprueba merge.
- **Diseñador:** UX, estados, accesibilidad, tokens visuales C · Asserta; entrega mocks y revisa capturas.
- **Arquitecto/senior:** contratos, invariantes y ADR; implementa tareas complejas con plan aprobado.
- **Programador:** cambios pequeños y tests; no toma decisiones de arquitectura unilateralmente.
- **Auditor principal:** revisión de dominio, seguridad, permisos y casos límite; no corrige silenciosamente fuera de alcance.
- **Auditor secundario:** revisión independiente de regresiones, tests y evidencia; sin autoaprobación del autor.
- **Investigador:** contrasta documentación oficial, licencias y compatibilidad; cita fuentes y fechas, no inventa APIs.

## Comandos objetivo (a crear en `AP-007`, no existentes aún hasta aprobar Gate F0)
`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration`, `pnpm test:e2e`, `pnpm test:security`, `pnpm test:performance`, `pnpm build`, `pnpm db:migrate`, `pnpm license:check`. Usar comandos reales que defina el repo; reportar explícitamente si todavía no existen. GitHub Actions requiere checks verdes y revisión humana.

## Plantilla de entrega por agente
```text
Ticket / RF / RNF:
Plan aprobado:
Archivos y cambio mínimo:
Invariantes verificadas:
Comandos + resultados:
Evidencia (tests, capturas, logs sanitizados):
Limitaciones y riesgos:
Decisiones pendientes / ADR:
Siguiente paso (sin ejecutar fuera de alcance):
```
