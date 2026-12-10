import { describe, expect, it } from 'vitest';
import { estimatePurchaseTime, formatWorkDuration } from './purchase';
import { timeOnDate } from './salaryEngine';
import { defaultData } from './storage';
import type { Settings } from './types';

const settings: Settings = {
  ...defaultData.settings,
  monthlySalary: 15120,
  includeLunch: true,
  workMode: 'double',
};

describe('purchase converter', () => {
  it('converts a price into paid work time at the current hourly rate', () => {
    const now = new Date(2026, 10, 4, 9, 0, 0);
    expect(estimatePurchaseTime(360, settings, [], now)).toEqual({
      availableAt: timeOnDate('2026-11-04', '13:30'),
      workMs: 4.5 * 60 * 60 * 1000,
    });
  });

  it('skips unpaid lunch in both working time and calendar time', () => {
    const now = new Date(2026, 10, 4, 9, 0, 0);
    const withoutLunch = { ...settings, includeLunch: false };
    expect(estimatePurchaseTime(360, withoutLunch, [], now)).toEqual({
      availableAt: timeOnDate('2026-11-04', '14:00'),
      workMs: 4 * 60 * 60 * 1000,
    });
  });

  it('continues from a weekend to the next scheduled workday', () => {
    const now = new Date(2026, 10, 7, 10, 0, 0);
    expect(estimatePurchaseTime(720, settings, [], now)).toEqual({
      availableAt: timeOnDate('2026-11-09', '18:00'),
      workMs: 9 * 60 * 60 * 1000,
    });
  });

  it('uses overtime multipliers without counting unpaid gaps', () => {
    const now = new Date(2026, 10, 4, 9, 0, 0);
    const overtime = [{
      id: 'overtime',
      date: '2026-11-04',
      type: 'overtime' as const,
      start: '19:00',
      end: '21:00',
      multiplier: 1.5,
    }];
    const estimate = estimatePurchaseTime(800, settings, overtime, now);
    expect(estimate?.availableAt).toBe(timeOnDate('2026-11-04', '19:40'));
    expect(estimate?.workMs).toBe((9 * 60 + 40) * 60 * 1000);
  });

  it('handles zero and invalid prices', () => {
    const now = new Date(2026, 10, 4, 9, 0, 0);
    expect(estimatePurchaseTime(0, settings, [], now)).toEqual({ availableAt: now.getTime(), workMs: 0 });
    expect(estimatePurchaseTime(-1, settings, [], now)).toBeNull();
    expect(estimatePurchaseTime(Infinity, settings, [], now)).toBeNull();
  });

  it('formats short and long work durations', () => {
    expect(formatWorkDuration(45_000)).toBe('45 秒');
    expect(formatWorkDuration(4 * 60 * 60 * 1000)).toBe('4 小时');
    expect(formatWorkDuration(90 * 60 * 1000)).toBe('1 小时 30 分钟');
  });
});
