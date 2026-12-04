import { z } from 'zod';
import { orgAdministratorIds } from '@asserta/authorization';
import { createCalendarService, CalendarError } from '@asserta/database/calendars';
import type { createDb } from '@asserta/database/auth';
import { isValidIsoDate, validateCalendar } from '@asserta/scheduling-engine';
import type { CalendarValidator } from '@asserta/contracts';

const minutes = z.number().int().min(0).max(1440);
const snapshot = {
  timezone: z
    .string()
    .min(1)
    .max(100)
    .refine((value) => {
      // Offset strings are not IANA names; UTC and IANA aliases supported by ICU are valid.
      if (/^[+-]/.test(value)) return false;
      try {
        new Intl.DateTimeFormat('en', { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }),
  weekdayMinutes: z.array(minutes).length(7),
  exceptions: z
    .array(
      z
        .object({
          date: z.string().refine(isValidIsoDate),
          availableMinutes: minutes,
          reasonCode: z.string().regex(/^[A-Z][A-Z0-9_]{0,31}$/),
        })
        .strict(),
    )
    .max(10000),
};
const create = z.object({ ...snapshot, name: z.string().trim().min(1).max(200) }).strict();
const publish = z
  .object({ ...snapshot, expectedVersion: z.number().int().min(1).max(2147483646) })
  .strict();
function parse<T extends z.infer<typeof create> | z.infer<typeof publish>>(
  schema: z.ZodType<T>,
  input: unknown,
): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new CalendarError(400, 'INVALID_REQUEST');
  const value = parsed.data;
  const dates = value.exceptions.map((e) => e.date);
  if (
    new Set(dates).size !== dates.length ||
    validateCalendar({
      weekdayMinutes: value.weekdayMinutes,
      exceptions: value.exceptions.map((e) => ({ date: e.date, minutes: e.availableMinutes })),
    }).length
  )
    throw new CalendarError(400, 'INVALID_CALENDAR');
  return value;
}
export const calendarValidator: CalendarValidator = {
  create: (input) => parse(create, input),
  publish: (input) => parse(publish, input),
};
export function createCalendars(
  db: ReturnType<typeof createDb>,
  context: { orgId: string; actorId: string; correlationId: string },
  clock: () => number,
) {
  return createCalendarService(db, context, clock, orgAdministratorIds, calendarValidator);
}
