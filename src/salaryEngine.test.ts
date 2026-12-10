import { describe, expect, it } from 'vitest';
import {
  calculateEarnings,
  calculatePeriodEarnings,
  getBaseSecondRate,
  isScheduledWorkday,
  timeOnDate,
} from './salaryEngine';
import { defaultData } from './storage';
import type { DayException, Settings } from './types';

const settings: Settings = {
  ...defaultData.settings,
  monthlySalary: 15120,
  includeLunch: true,
  workMode: 'double',
  alternateAnchor: '2026-11-02',
};

function exception(input: Partial<DayException> & Pick<DayException, 'type'>): DayException {
  return {
    id: crypto.randomUUID(),
    date: '2026-11-04',
    start: '09:00',
    end: '18:00',
    ...input,
  };
}

function earnedOnWednesday(to: string, exceptions: DayException[] = [], customSettings = settings) {
  return calculateEarnings(
    customSettings,
    exceptions,
    timeOnDate('2026-11-04', '09:00'),
    timeOnDate('2026-11-04', to),
  ).total;
}

describe('salary engine', () => {
  it('spreads the same monthly salary over paid time with or without lunch', () => {
    const withoutLunch = { ...settings, includeLunch: false };
    expect(earnedOnWednesday('18:00')).toBe(720);
    expect(earnedOnWednesday('18:00', [], withoutLunch)).toBe(720);
    expect(getBaseSecondRate(settings, new Date(2026, 10, 4))).toBeCloseTo(80 / 3600);
    expect(getBaseSecondRate(withoutLunch, new Date(2026, 10, 4))).toBeCloseTo(90 / 3600);
    expect(earnedOnWednesday('13:00')).toBe(320);
    expect(earnedOnWednesday('13:00', [], withoutLunch)).toBe(270);
  });

  it('subtracts unpaid leave but keeps paid leave in paid time', () => {
    const unpaid = exception({ type: 'leave', start: '09:00', end: '10:00', paid: false });
    const paid = exception({ type: 'leave', start: '09:00', end: '10:00', paid: true });
    expect(earnedOnWednesday('18:00', [unpaid])).toBe(640);
    expect(earnedOnWednesday('18:00', [paid])).toBe(720);
  });

  it('handles rest days and compensatory work as normal paid segments', () => {
    const rest = exception({ type: 'rest' });
    const saturdayWork = exception({ type: 'extra_work', date: '2026-11-07' });
    expect(earnedOnWednesday('18:00', [rest])).toBe(0);
    expect(calculateEarnings(
      settings,
      [saturdayWork],
      timeOnDate('2026-11-07', '00:00'),
      timeOnDate('2026-11-08', '00:00'),
    ).total).toBe(720);
  });

  it('uses an independent overtime multiplier without double counting overlaps', () => {
    const overtime = exception({ type: 'overtime', start: '17:00', end: '19:00', multiplier: 1.5 });
    const result = calculateEarnings(
      settings,
      [overtime],
      timeOnDate('2026-11-04', '09:00'),
      timeOnDate('2026-11-04', '19:00'),
    );
    expect(result.normal).toBe(640);
    expect(result.overtime).toBe(240);
    expect(result.total).toBe(880);
  });

  it('adds a business trip allowance only after its effective time', () => {
    const trip = exception({ type: 'business_trip', start: '10:00', allowance: 100 });
    expect(earnedOnWednesday('09:30', [trip])).toBe(40);
    expect(earnedOnWednesday('18:00', [trip])).toBe(820);
  });

  it('supports double, single and alternating Saturday schedules', () => {
    expect(isScheduledWorkday('2026-11-07', settings)).toBe(false);
    expect(isScheduledWorkday('2026-11-07', { ...settings, workMode: 'single' })).toBe(true);
    expect(isScheduledWorkday('2026-11-07', { ...settings, workMode: 'alternate' })).toBe(true);
    expect(isScheduledWorkday('2026-11-14', { ...settings, workMode: 'alternate' })).toBe(false);
  });

  it('derives today, this week and this month from the same timeline', () => {
    const now = new Date(2026, 10, 4, 18, 0, 0);
    expect(calculatePeriodEarnings('daily', settings, [], now).total).toBe(720);
    expect(calculatePeriodEarnings('weekly', settings, [], now).total).toBe(2160);
    expect(calculatePeriodEarnings('monthly', settings, [], now).total).toBe(2160);
  });
});
