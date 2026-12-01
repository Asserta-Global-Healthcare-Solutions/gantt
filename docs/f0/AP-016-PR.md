# feat(AP-016): calendario civil puro y verificación Node/Chromium

El motor necesitaba una conversión civil determinista entre fechas e índices laborables. Se implementan B/Bend/dateOf, minutos por excepciones, horizonte de diez años y todayIn con zona explícita; Intl solo en ese adaptador. Sin reloj, Temporal, Node, DOM ni dependencias externas en producción.

Trazabilidad: RF-09, RNF-10/11, ADR-001/003, engine-contract 1.1.1 §3. [Informe y benchmark](AP-016-entrega.md).

Validación local: 60 pruebas pasadas y 102 casos del resto del motor explícitamente omitidos; 3 fixtures kind calendar ejecutados sin modificarlos. Propiedades fast-check con semillas fijas y oráculo ingenuo independiente; 1 prueba Chromium byte a byte; lint/typecheck: exit 0. Microbenchmark con 20 muestras de calentamiento y 50 muestras medidas, hardware/versiones y p50/p95 versionados; no representa el benchmark de 1.000 tareas/2.000 vínculos, que corresponde a AP-019.

Auditor independiente ejecutó 4.500 inversas y siete zonas inválidas (exit 0). Corregido fallback de zona al entorno y corpus que omitía consultas de calendarios inválidos; A1 conserva sus negativos y añade control de Intl. Revisión final separada del coordinador; revisión humana de casos nuevos 1.1.1 sigue pendiente.

Incluye parche exacto cross-spawn CVE-2026-137199, sin desactivar madurez general. Instalación congelada y audit sin vulnerabilidades: exit 0. CI añade isomorfía y artefacto del benchmark; resultado remoto por comprobar.

Sin migración de datos ni cambio de UX. Rollback: revertir consumidores nuevos junto con el paquete. Compatibilidad Safari/Firefox y resto del motor quedan en sus tickets. Requiere revisión humana antes de merge a main; sin despliegue ni declaración ENS.
