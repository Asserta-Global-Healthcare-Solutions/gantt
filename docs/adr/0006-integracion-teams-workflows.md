# ADR-006 · Integración saliente con Microsoft Teams Workflows

| Campo | Valor |
|---|---|
| Estado | **Propuesta técnica — pendiente de IT y Seguridad (`P-22`; no bloquea F0–F4)** |
| Fecha | 2026-11-27 (rev. 2026-11-30) |
| Responsable | IT + Seguridad (`P-22`) |
| Requisitos | `RF-28`, `RF-30`, `RNF-14` |
| Tickets | `AP-046`, `AP-047` |

## 1. Contexto
Los conectores heredados de Office 365 están retirados desde mayo de 2026. Asserta Projects debe enviar alertas operativas seleccionadas a canales de Microsoft Teams sin ampliar scopes globales de Microsoft Graph y sin filtrar datos confidenciales ni costes.

## 2. Decisión técnica propuesta
1. **Mecanismo:** Microsoft Teams Workflows / Power Automate con Adaptive Card mínima (identificador de proyecto/tarea, tipo de evento, texto no sensible y enlace corporativo a la app; **sin costes, sin comentarios ni datos de proyectos restringidos fuera de canales con audiencia validada**).
2. **Autenticación prioritaria restringida al tenant (`AP-005 02 §6`):**
   - **Prioridad 1:** modo restringido al tenant (`Any user in my tenant` / `Specific users in my tenant`) mediante token OAuth Bearer de Microsoft Entra ID (`aud: https://service.flow.microsoft.com/`), **sin asumir firma SAS en la URL** (verificado en Microsoft Learn: los modos de tenant omiten `&sig=`).
   - **Matiz verificado en `AP-005`:** el disparador nativo «When a Teams webhook request is received» presenta limitaciones reportadas en campo con tokens *app-only* (Client Credentials). **Condición previa obligatoria antes de `AP-046`:** PoC en el tenant real de Asserta comparando disparador nativo de Teams frente a disparador HTTP de Power Automate autenticado por Service Principal + acción «Post card in a chat or channel».
   - **Prohibición por defecto:** el modo anónimo `Anyone` (URL con parámetro `&sig=` SAS) queda **prohibido salvo aceptación expresa y documentada del riesgo por IT y Seguridad**.
3. **Gobierno y seguridad del conector (`AP-046`, `ST-15`):**
   - Flujo propiedad de una **cuenta de servicio con co-propietarios** (evitar rotura por baja individual, `R-06`).
   - Credenciales y URL almacenadas exclusivamente en gestor de secretos corporativo (`encryptedCredentialRef`), nunca en BD en claro, repositorio ni logs; soporte de rotación y desactivación inmediata.
   - **Protección SSRF:** allowlist estricta de dominios HTTPS de Power Automate/Logic Apps aprobados por IT, validación DNS/IP contra rangos privados/loopback, prohibición de redirecciones HTTP, timeouts acotados.
4. **Resiliencia e idempotencia (`RNF-14`):**
   - Ejecución exclusivamente en `apps/worker` desde `outbox_event`; deduplicación lógica por `(eventId, channel, recipient)`; manejo de `429` (`Retry-After`) y `5xx` con backoff exponencial + jitter, límite de reintentos y DLQ con redrive manual auditado.
   - Un fallo de Teams **nunca** bloquea el guardado del proyecto ni las notificaciones in-app.

## 3. Pendiente y bloqueo exacto
- **`P-22` (IT + Seguridad):** licencias Workflows/Power Automate, PoC de Service Principal en tenant real, cuenta de servicio con co-owners y lista de canales aprobados. **Bloquea `AP-046` y `AP-047` (F5); NO bloquea F0–F4.**

## 4. Pruebas obligatorias
`ST-15` (SSRF/allowlist/redirecciones), `AT-13` (envío de prueba, `429`/timeout con reintento y DLQ sin bloquear guardado de tareas).
