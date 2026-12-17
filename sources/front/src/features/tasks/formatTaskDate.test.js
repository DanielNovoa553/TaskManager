import { describe, expect, it } from 'vitest';
import { formatTaskDate } from './formatTaskDate.js';

describe('formatTaskDate', () => {
  it('muestra la fecha y hora en español y en la zona local', () => {
    const localDate = new Date(2026, 11, 16, 14, 5);
    expect(formatTaskDate(localDate.toISOString())).toBe('16-dic-26 14:05');
  });

  it('rechaza fechas que no se pueden interpretar', () => {
    expect(() => formatTaskDate('not-a-date')).toThrow(RangeError);
  });
});
