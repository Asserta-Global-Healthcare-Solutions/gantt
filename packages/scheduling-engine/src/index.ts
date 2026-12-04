// Motor de planificacion puro e isomorfico (ADR-003). Contrato normativo: docs/f0/AP-004-contrato-motor.md
// AP-016 calendario; AP-018 validacion; AP-019 forward. AP-020 rollup; CPM AP-027 pendiente.
export const ENGINE_CONTRACT_VERSION = '1.1.1' as const;

export * from './calendar/index.ts';

export * from './validation/index.ts';

export * from './forward/index.ts';

export * from './rollup/index.ts';
