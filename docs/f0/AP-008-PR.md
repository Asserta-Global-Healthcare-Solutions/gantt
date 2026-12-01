# feat(AP-008): base PostgreSQL 17, migraciones y roles mínimos

La aplicación necesitaba una base persistente reproducible y constraints que rechazaran autoasignaciones, hechos incoherentes y cruces de proyecto. Se incorpora el catálogo Drizzle inicial, tres migraciones SQL explícitas, roles separados, semillas sintéticas idempotentes, consultas de preferencias por userId y pruebas reales PostgreSQL 17.11.

Trazabilidad: RF-03/04/13/14/34, RNF-10/11/12, ST-04/06/13, ADR-001/004/008/009. [Informe y límites](AP-008-entrega.md).

Validación local: integración 108/108, unitarias/arquitectura A6 29/29, lint, typecheck, db:generate sin diferencias, CLI migrate y dos seeds (segunda crea 0 proyectos): exit 0. En integration/f1 junto con AP-016: 72 unitarias, 108 integración, 2 E2E y 1 isomorfía. Instalación congelada, audit 0 vulnerabilidades, licencias, SBOM y gitleaks: exit 0. Se añade job PostgreSQL real a CI; resultado remoto por comprobar.

Seguridad: corregidos xid falseable y reactivación de grants a equipos; pruebas positivas/negativas. Overrides acotados de cross-spawn y esbuild con licencia/madurez verificadas. No se debilitan checks ni privilegios. Auditoría independiente inicial y revisión final separada del coordinador, sin aprobación humana simulada.

Migración: bootstrap de roles solo en volumen nuevo; aplicar SQL con asserta_migrator, nunca con cuenta app. Expand-only; ante fallo corregir hacia delante, sin borrar datos/volúmenes. Sin despliegue. AP-012 crea economic_history; autorización de servicio y preferencias API quedan en sus tickets. No se declaran ejecutadas esas ST futuras ni cumplimiento ENS.

Requiere revisión humana antes de merge a main. Sin cambios de UI ni capturas aplicables.
