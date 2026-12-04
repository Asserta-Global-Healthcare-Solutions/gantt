export interface CalendarSnapshotInput {
  timezone: string;
  /** Monday through Sunday. */
  weekdayMinutes: number[];
  exceptions: { date: string; availableMinutes: number; reasonCode: string }[];
}
export type CalendarCreateInput = CalendarSnapshotInput & { name: string };
export type CalendarPublishInput = CalendarSnapshotInput & { expectedVersion: number };
/** Validation runs inside the authorized transaction; infrastructure does not import the engine. */
export interface CalendarValidator {
  create(input: unknown): CalendarCreateInput;
  publish(input: unknown): CalendarPublishInput;
}
