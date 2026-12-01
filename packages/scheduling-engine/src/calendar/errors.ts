/**
 * Codigos de `ValidationError` del contrato (AP-004 §8) que produce el calendario.
 * `HORIZON_EXCEEDED` lo evalua el motor tras el calculo (`Calendar.exceedsHorizon`).
 */
export type CalendarErrorCode =
  'CALENDAR_NO_WORKING_DAYS' | 'PROJECT_START_NON_WORKING' | 'HORIZON_EXCEEDED';

export interface CalendarValidationError {
  readonly code: CalendarErrorCode;
}

/**
 * Violacion de precondicion estructural (fecha mal formada, minutos negativos, indice fuera del
 * rango ISO...). No es un `ValidationError` del contrato: la capa de esquema (Zod/CHECK) debe
 * rechazarlo antes de llegar al motor; aqui falla de forma explicita en lugar de calcular mal.
 */
export type CalendarInputErrorCode =
  | 'INVALID_ISO_DATE'
  | 'INVALID_CALENDAR'
  | 'INVALID_INDEX'
  | 'INDEX_OUT_OF_RANGE'
  | 'INVALID_TIMEZONE'
  | 'INVALID_INSTANT';

export class CalendarInputError extends Error {
  readonly code: CalendarInputErrorCode;

  constructor(code: CalendarInputErrorCode, message: string) {
    super(message);
    this.name = 'CalendarInputError';
    this.code = code;
  }
}
