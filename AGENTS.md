# AGENTS.md — Asserta Projects (v1.1)

## Misión y autoridad
Implementar la webapp según la especificación consolidada v1.1 (`docs/01..08`), el contrato normativo del motor (`engine-contract 1.1.0`, `docs/f0/AP-004-contrato-motor.md`), el sistema de diseño oficial **C · Asserta** (`docs/f0/AP-002a-sistema-diseno-c.md`) y los ADR consolidados (`docs/adr/0001..0010`). Fuente de verdad: decisiones aprobadas y `RF-01..34` / `RNF-01..14`; si se contradicen, detener ese ticket y elevar pregunta al responsable, no inventar. Las decisiones corporativas pendientes (`docs/f0/AP-001-05-decisiones-pendientes.md`) nunca se dan por aprobadas. Ningún agente autoriza merge a `main`, push, producción, cambios de alcance, permisos o compras por sí mismo.

## Flujo obligatorio por ticket (Plan Mode)
1. Leer `README.md`, `AGENTS.md`, `RF`/`RNF` y `ADR` que correspondan al ticket `AP-xxx`; cargar solo los archivos necesarios. Comprobar `git status`, rama, dependencias y tests previos. No asumir que commits de otros agentes son tuyos.
2. Entregar plan antes de editar: objetivo, requisitos, archivos previstos, invariantes, riesgos, alternativas, pruebas, fuera de alcance y preguntas. Esperar aprobación humana explícita de ese plan. No ejecutar cambios destructivos ni modificar código durante Plan Mode.
3. Implementar diff mínimo en rama `feat/AP-xxx-slug` o `fix/AP-xxx-slug`; evitar refactor general, cambios de stack, versiones o lockfile ajenos. Si aparece necesidad de ampliar alcance, detener y pedir aprobación. No revertir cambios ajenos ni usar force-push.
4. Ejecutar pruebas focalizadas, lint/typecheck, integración si toca DB, E2E si cambia UX, pruebas negativas si toca autorización. Reportar comandos reales, exit codes, tests pasados/fallidos/no ejecutados. Nunca inventar evidencia o cobertura.
5. Revisar diff contra criterios; auditor independiente verifica seguridad, dominio y regresión. PR humano con descripción, IDs RF/RNF, pruebas, migración/rollback, capturas si UI y riesgos residuales. No merge/deploy sin aprobación.
6. Actualizar docs, ADR si aprobado, trazabilidad y backlog; cerrar ticket solo cuando criterios verificados. Mantener datos y logs sintéticos.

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
