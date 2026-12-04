# AP-015a — recuperación de controles antes de AP-022

2026-12-04. Base `origin/main 0a9acdc`: PR23 integrada externamente, no por el agente. Worktree `ap022`, rama temporal `fix/AP-015a-regression-gates`. El baseline de la siguiente tarea detecta2 fallos de774 pruebas: aislamiento de PoC y duplicados del backlog. No se toca CI ni se espera su resultado.

Plan revisado (autorización permanente): mover el comprobador visual a `tests/prototype`, donde pertenece su importación de fixtures PoC; actualizar referencias documentales. No cambiar ni relajar el control arquitectónico. Consolidar las filas duplicadas AP-019/020/021 que dejó el merge, conservando criterios idénticos y el último estado respaldado; BOM UTF-8 y61 tickets únicos. Sin código de aplicación, dependencias, migraciones o datos reales. Riesgo: elegir una fila obsoleta; comparar todos los campos salvo estado antes de consolidar y conservar el estado final verificado.

El import del comprobador ampliado se añadió después de la pasada general de AP-015a. Aunque el script pasó su ejecución focalizada, faltó repetir el control arquitectónico tras ese añadido; la evidencia anterior774 no se debe atribuir a ese último estado. Los duplicados provienen de la integración posterior. Esta corrección no inventa éxito previo ni elimina tests para conseguir verde.

Verificación prevista: pruebas de arquitectura/integridad, suite completa, lint/typecheck y ejecución real del comprobador trasladado. Sin repetir DB/E2E/build de producto al no cambiarlo. Revisión separada del autor, no independiente. Publicar corrección y continuar AP-022 sobre la base técnica reparada.

Resultados observados: arquitectura35/35 y suite completa774/45 fixtures futuros omitidos, exit0; comprobador trasladado10 pantallas y comprobaciones normativas, exit0; typecheck exit0. Lint inicial detecto globals Node del script al cambiar carpeta: imports explicitos node:process/node:url, sin relajar ESLint. Lint final exit0.

Publicada [PR #24](https://github.com/Asserta-Global-Healthcare-Solutions/gantt/pull/24) hacia main, implementacion41f0e25. Sin merge ni consulta de CI por el agente.
