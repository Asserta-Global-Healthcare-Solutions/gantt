import { describe, expect, it } from 'vitest';
import { calendarValidator } from './service.ts';
const valid = () => ({
  name: ' Synthetic ',
  timezone: 'Europe/Madrid',
  weekdayMinutes: [480, 480, 480, 480, 480, 0, 0],
  exceptions: [{ date: '2028-02-29', availableMinutes: 0, reasonCode: 'FESTIVO' }],
});
describe('immutable calendar snapshot validation', () => {
  it('normalizes name and accepts partial days, weekend exceptions, UTC and IANA zones', () => {
    expect(calendarValidator.create(valid()).name).toBe('Synthetic');
    for (const timezone of ['UTC', 'Europe/Madrid', 'America/New_York']) {
      const input = {
        timezone: valid().timezone,
        weekdayMinutes: valid().weekdayMinutes,
        exceptions: valid().exceptions,
      };
      expect(
        calendarValidator.publish({
          ...input,
          timezone,
          expectedVersion: 1,
          exceptions: [{ date: '2026-12-06', availableMinutes: 240, reasonCode: 'EXTRA' }],
        }).timezone,
      ).toBe(timezone);
    }
  });
  it.each([
    { validFrom: '2026-01-01' },
    { id: 'client-id' },
    { createdBy: 'actor' },
    { version: 9 },
    { name: ' ' },
    { name: 'x'.repeat(201) },
    { timezone: '+01:00' },
    { timezone: 'invalid' },
    { weekdayMinutes: [0, 0, 0, 0, 0, 0, 0] },
    { weekdayMinutes: [480] },
    { weekdayMinutes: [-1, 0, 0, 0, 0, 0, 0] },
    { weekdayMinutes: [1441, 0, 0, 0, 0, 0, 0] },
    { weekdayMinutes: [1.1, 0, 0, 0, 0, 0, 0] },
    { exceptions: [{ date: '2026-02-29', availableMinutes: 0, reasonCode: 'FESTIVO' }] },
    { exceptions: [{ date: '2028-02-29', availableMinutes: 1441, reasonCode: 'FESTIVO' }] },
    { exceptions: [{ date: '2028-02-29', availableMinutes: 0, reasonCode: 'free text' }] },
    {
      exceptions: [
        { date: '2028-02-29', availableMinutes: 0, reasonCode: 'FESTIVO', note: 'private' },
      ],
    },
    { exceptions: Array.from({ length: 2 }, () => valid().exceptions[0]) },
    { exceptions: undefined },
  ])('rejects unsafe or invalid snapshot %j', (patch) => {
    expect(() => calendarValidator.create({ ...valid(), ...patch })).toThrow();
  });
  it.each([0, -1, 1.5, 2147483647, '1', undefined])(
    'rejects expectedVersion %s',
    (expectedVersion) => {
      const input = {
        timezone: valid().timezone,
        weekdayMinutes: valid().weekdayMinutes,
        exceptions: valid().exceptions,
      };
      expect(() => calendarValidator.publish({ ...input, expectedVersion })).toThrow();
    },
  );
});
