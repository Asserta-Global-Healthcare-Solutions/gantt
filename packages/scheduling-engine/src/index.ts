// Motor de planificacion puro e isomorfico (ADR-003). Contrato normativo: docs/f0/AP-004-contrato-motor.md
// AP-016: calendario civil. La planificacion (AP-018..020) queda pendiente.
export const ENGINE_CONTRACT_VERSION = '1.1.1' as const;

export * from './calendar/index.ts';
