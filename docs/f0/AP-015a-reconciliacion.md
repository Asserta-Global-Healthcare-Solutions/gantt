# AP-015a — reconciliación de P1-10

2026-12-04. Se corrige el prototipo sintético antes de trasladar el shell C al producto. No se convierte el simulador en implementación de permisos ni se aprueban decisiones corporativas. La galería histórica de 17 pantallas mantiene su evidencia original; se añade la ruta de historial como pantalla 18 del prototipo actual.

| Registro §5 | Reconciliación y verificación |
|---|---|
| 1 | Alta: propietario inicial creador, campo de solo lectura y guardado con `role.userId`. Gate navegador verifica `readonly`. |
| 2 | Duración inicial 8h, máximo 72h y capability explícita. P-15/AP-011b sigue bloqueado por definición de concedente: formulario deshabilitado, sin solicitudes/aprobaciones simuladas. Gate comprueba duración/campo/bloqueo. |
| 3 | Grants usan capabilities válidas, sin roles de membresía; metadatos de motivo, caducidad, aprobador, origen e `includesRestricted` visibles. Identidades distintas en fixtures; `audit.read`/`financial.write` explícitos. Administración no hereda contenido. Gate comprueba metadatos/identidades/capabilities. Concesión nueva indisponible hasta su flujo aprobado. |
| 4 | Miembros muestran grants económicos con origen/aprobador/caducidad, por separado del rol. Lectura financiera no habilita presupuesto: campo de solo lectura y guardar deshabilitado sin `financial.write`. Gate verifica lectura sin escritura. Retirado el umbral presupuestario arbitrario del formulario. |
| 5 | Catálogo borrador/activo/en_pausa/completado/archivado; riesgo es salud. Gate comprueba todos los estados del fixture. |
| 6 | Leyenda de salud sin regla económica >15%, con bloqueada/sobrecarga y gris. Verificado por revisión de fuente; producción no inventa salud antes de su servicio. |
| 7 | Auditoría filtra ALLOW/DENY/ERROR. Gate comprueba ERROR. |
| 8 | Sobrecarga diaria/semanal se compara con calendario y excepción del recurso, descontando ausencia, sin umbral universal 8h. Gate verifica excepción sintética MP de 6h. |
| 9 | Movimiento de hitos impide en_curso/bloqueada antes del diálogo; revisión de fuente. La UX de producto sigue AP-025, no se declara implementada aquí. |
| 10 | Historial de proyecto añadido y enlazado; prioridad; reapertura con motivo; campos de alta/baja/transferencia y sustitución explícita; personas Dirección/Lector/Recursos. Controles de membresía/propiedad indisponibles en el simulador, sin inventar autorización. Gate carga historial/personas; revisión de fuente para campos y motivos. Editores de producto en sus tickets. |
| 11 | Enviar/aprobar hoja semanal indisponibles: el agregado no está aprobado. AP-039 mantiene la unidad `time_entry`; no se inventa el agregado. |
| 12 | Sin cambio de decisión: historial económico autorizado desde `economic_history`, resuelto previamente por P1-8. |
| 13 | Ninguna aprobación semanal operable; se conserva además la guardia contra aprobación propia. La validación por entrada corresponde a AP-039. |

Comando reproducible: `node tests/prototype/check-ap002b.mjs`. Sirve solo extensiones conocidas mediante interceptación local del navegador, sin publicar la raíz ni `.env`. Diez pantallas cargadas, sin errores de ejecución; comprobaciones normativas anteriores con exit0. La primera versión del comprobador omitía MIME `.mjs` y no cargaba el oráculo: fallo de infraestructura corregido, sin atribuir éxito a esas cargas iniciales.

La reconciliación elimina las propuestas contradictorias del shell adoptado. P-15 y el agregado AP-039 permanecen pendientes, con controles inoperables; no se han resuelto por decisión del agente. Cierre visual humano D-F0-8 y Safari/Firefox aprobados por IT P-30 siguen pendientes, separados de la evidencia técnica local.
