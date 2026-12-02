# AP-011b — Cuestión normativa de break-glass (2026-12-02)

Estado: pendiente del responsable/Seguridad (P-15); solo el flujo break-glass se detiene. No cambiar modelo/CHECK ni inventar aprobaciones; AP-012 sigue independiente.

Investigación documental independiente /root/ap008, solo lectura:

- docs/05-MODELO-DATOS.md §1 access_grant: destinatario user distinto de grantedBy, approvedBy distinto de ambos. Cuando hay approvedBy exige tres identidades.
- access_request solo define requesterId/approverId/grantId; no conserva concedente ni transición para acreditar su intervención.
- ADR-004 §3 y ST-08/AT-21 describen solicitante y tercero aprobador, sin correspondencia inequívoca al concedente. Los seeds son sintéticos y usan approverId que coincide con grantedBy del grant, mientras approvedBy es otro perfil; no equivalen a una decisión de negocio.

Es una laguna de flujo, no imposibilidad de representar tres actores. Falta definir quién concede y cómo se acredita: elegir un owner automático, interpretar otra aprobación o guardar estado arbitrario en auditoría sería inventar alcance.

Pregunta elevada: aportar el flujo aprobado que identifica grantedBy y sus transiciones, o aprobar expresamente la modificación normativa correspondiente por la autoridad competente. P-15 de aprobadores/plazos sigue pendiente; los valores propuestos no se ratifican. No pedir aprobación de ejecución técnica ordinaria ni detener tickets independientes.
