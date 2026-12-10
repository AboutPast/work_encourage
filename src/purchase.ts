import { addDays, getBaseSecondRate, getDayTimeline, startOfDay, toDateKey } from './salaryEngine';
import type { DayException, Settings } from './types';

export interface PurchaseEstimate {
  availableAt: number;
  workMs: number;
}

export function estimatePurchaseTime(
  price: number,
  settings: Settings,
  exceptions: DayException[],
  now: Date,
): PurchaseEstimate | null {
  if (!Number.isFinite(price) || price < 0) return null;
  if (price === 0) return { availableAt: now.getTime(), workMs: 0 };

  let remaining = price;
  let workMs = 0;
  const cursor = startOfDay(now);
  const limit = addDays(cursor, 3650).getTime();

  while (cursor.getTime() < limit) {
    const dateKey = toDateKey(cursor);
    const rate = getBaseSecondRate(settings, cursor);
    const segments = getDayTimeline(dateKey, settings, exceptions)
      .map((segment) => ({
        start: Math.max(now.getTime(), segment.start),
        end: segment.end,
        rate: rate * segment.multiplier,
      }))
      .filter((segment) => segment.end > segment.start && segment.rate > 0)
      .sort((a, b) => a.start - b.start);

    for (const segment of segments) {
      const durationMs = segment.end - segment.start;
      const possible = (durationMs / 1000) * segment.rate;
      if (possible >= remaining) {
        const neededMs = (remaining / segment.rate) * 1000;
        return {
          availableAt: segment.start + neededMs,
          workMs: workMs + neededMs,
        };
      }
      remaining -= possible;
      workMs += durationMs;
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return null;
}

export function formatWorkDuration(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  if (totalSeconds < 60) return `${totalSeconds} 秒`;
  const totalMinutes = Math.ceil(totalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (!hours) return `${minutes} 分钟`;
  return minutes ? `${hours} 小时 ${minutes} 分钟` : `${hours} 小时`;
}
