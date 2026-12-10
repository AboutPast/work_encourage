import type {
  DayException,
  Earnings,
  PaidSegment,
  Period,
  Settings,
  TimeRange,
} from './types';

const DAY_MS = 86_400_000;

export function toDateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function fromDateKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function getPeriodBounds(period: Period, now: Date): TimeRange {
  const day = startOfDay(now);
  if (period === 'daily') {
    return { start: day.getTime(), end: addDays(day, 1).getTime() };
  }
  if (period === 'weekly') {
    const offset = (day.getDay() + 6) % 7;
    const monday = addDays(day, -offset);
    return { start: monday.getTime(), end: addDays(monday, 7).getTime() };
  }
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return {
    start: start.getTime(),
    end: new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime(),
  };
}

export function minutesFromTime(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function timeOnDate(dateKey: string, time: string): number {
  const date = fromDateKey(dateKey);
  const totalMinutes = minutesFromTime(time);
  date.setHours(Math.floor(totalMinutes / 60), totalMinutes % 60, 0, 0);
  return date.getTime();
}

function exceptionRange(exception: DayException): TimeRange {
  return {
    start: timeOnDate(exception.date, exception.start),
    end: timeOnDate(exception.date, exception.end),
  };
}

export function isScheduledWorkday(dateKey: string, settings: Settings): boolean {
  const date = fromDateKey(dateKey);
  const weekday = date.getDay();
  if (weekday >= 1 && weekday <= 5) return true;
  if (weekday === 0) return false;
  if (settings.workMode === 'single') return true;
  if (settings.workMode === 'double') return false;

  const anchor = fromDateKey(settings.alternateAnchor);
  const weekDifference = Math.floor((startOfDay(date).getTime() - startOfDay(anchor).getTime()) / (7 * DAY_MS));
  return ((weekDifference % 2) + 2) % 2 === 0;
}

function mergeRanges(ranges: TimeRange[]): TimeRange[] {
  const sorted = ranges
    .filter((range) => range.end > range.start)
    .sort((a, b) => a.start - b.start);
  const merged: TimeRange[] = [];
  for (const range of sorted) {
    const previous = merged.at(-1);
    if (previous && range.start <= previous.end) {
      previous.end = Math.max(previous.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

function subtractRanges(ranges: TimeRange[], cuts: TimeRange[]): TimeRange[] {
  let result = ranges.map((range) => ({ ...range }));
  for (const cut of cuts) {
    const next: TimeRange[] = [];
    for (const range of result) {
      if (cut.end <= range.start || cut.start >= range.end) {
        next.push(range);
        continue;
      }
      if (range.start < cut.start) next.push({ start: range.start, end: Math.min(cut.start, range.end) });
      if (cut.end < range.end) next.push({ start: Math.max(cut.end, range.start), end: range.end });
    }
    result = next.filter((range) => range.end > range.start);
  }
  return result;
}

function baseRangesForDay(dateKey: string, settings: Settings): TimeRange[] {
  if (!isScheduledWorkday(dateKey, settings)) return [];
  const work = [{ start: timeOnDate(dateKey, settings.workStart), end: timeOnDate(dateKey, settings.workEnd) }];
  if (settings.includeLunch) return work;
  const lunch = [{ start: timeOnDate(dateKey, settings.lunchStart), end: timeOnDate(dateKey, settings.lunchEnd) }];
  return subtractRanges(work, lunch);
}

function overtimeRanges(exceptions: DayException[]): PaidSegment[] {
  const relevant = exceptions.filter((exception) => exception.type === 'overtime');
  if (!relevant.length) return [];
  const boundaries = [...new Set(relevant.flatMap((item) => {
    const range = exceptionRange(item);
    return [range.start, range.end];
  }))].sort((a, b) => a - b);

  const result: PaidSegment[] = [];
  for (let index = 0; index < boundaries.length - 1; index += 1) {
    const start = boundaries[index];
    const end = boundaries[index + 1];
    const covering = relevant.filter((item) => {
      const range = exceptionRange(item);
      return range.start <= start && range.end >= end;
    });
    if (!covering.length) continue;
    const multiplier = Math.max(...covering.map((item) => item.multiplier ?? 1.5));
    const previous = result.at(-1);
    if (previous && previous.end === start && previous.multiplier === multiplier) {
      previous.end = end;
    } else {
      result.push({ start, end, kind: 'overtime', multiplier });
    }
  }
  return result;
}

export function getDayTimeline(dateKey: string, settings: Settings, exceptions: DayException[]): PaidSegment[] {
  const dayExceptions = exceptions.filter((exception) => exception.date === dateKey);
  const overtime = overtimeRanges(dayExceptions);
  const overtimeCuts = overtime.map(({ start, end }) => ({ start, end }));
  const unpaidCuts = dayExceptions
    .filter((exception) =>
      (exception.type === 'leave' && !exception.paid) || exception.type === 'rest')
    .map(exceptionRange);

  const normalBase = subtractRanges(baseRangesForDay(dateKey, settings), [...unpaidCuts, ...overtimeCuts]);
  const extraWork = dayExceptions
    .filter((exception) => exception.type === 'extra_work')
    .map(exceptionRange);
  const normal = mergeRanges([...normalBase, ...subtractRanges(extraWork, overtimeCuts)])
    .map((range) => ({ ...range, kind: 'normal' as const, multiplier: 1 }));

  return [...normal, ...overtime].sort((a, b) => a.start - b.start);
}

export function getMonthlyBaseSeconds(settings: Settings, year: number, month: number): number {
  let seconds = 0;
  const cursor = new Date(year, month, 1);
  while (cursor.getMonth() === month) {
    seconds += baseRangesForDay(toDateKey(cursor), settings)
      .reduce((sum, range) => sum + (range.end - range.start) / 1000, 0);
    cursor.setDate(cursor.getDate() + 1);
  }
  return seconds;
}

export function getBaseSecondRate(settings: Settings, date: Date): number {
  const seconds = getMonthlyBaseSeconds(settings, date.getFullYear(), date.getMonth());
  return seconds > 0 ? settings.monthlySalary / seconds : 0;
}

const emptyEarnings = (): Earnings => ({ total: 0, normal: 0, overtime: 0, allowance: 0 });

export function calculateEarnings(
  settings: Settings,
  exceptions: DayException[],
  from: number,
  to: number,
): Earnings {
  const result = emptyEarnings();
  if (to <= from) return result;

  const cursor = startOfDay(new Date(from));
  const lastDay = startOfDay(new Date(to));
  while (cursor.getTime() <= lastDay.getTime()) {
    const dateKey = toDateKey(cursor);
    const rate = getBaseSecondRate(settings, cursor);
    for (const segment of getDayTimeline(dateKey, settings, exceptions)) {
      const start = Math.max(from, segment.start);
      const end = Math.min(to, segment.end);
      if (end <= start) continue;
      const amount = ((end - start) / 1000) * rate * segment.multiplier;
      result[segment.kind] += amount;
    }

    for (const exception of exceptions) {
      if (exception.date !== dateKey || exception.type !== 'business_trip' || !exception.allowance) continue;
      const effectiveAt = timeOnDate(exception.date, exception.start);
      if (effectiveAt >= from && effectiveAt < to) result.allowance += exception.allowance;
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  result.total = result.normal + result.overtime + result.allowance;
  return result;
}

export function calculatePeriodEarnings(
  period: Period,
  settings: Settings,
  exceptions: DayException[],
  now: Date,
): Earnings {
  const bounds = getPeriodBounds(period, now);
  return calculateEarnings(settings, exceptions, bounds.start, Math.min(now.getTime(), bounds.end));
}

export function getWorkSummary(
  settings: Settings,
  exceptions: DayException[],
  now: Date,
) {
  const dateKey = toDateKey(now);
  const timeline = getDayTimeline(dateKey, settings, exceptions);
  const normal = timeline.filter((segment) => segment.kind === 'normal');
  const totalSeconds = normal.reduce((sum, segment) => sum + (segment.end - segment.start) / 1000, 0);
  const elapsedSeconds = normal.reduce((sum, segment) => {
    const end = Math.min(now.getTime(), segment.end);
    return sum + Math.max(0, end - segment.start) / 1000;
  }, 0);
  const active = timeline.find((segment) => now.getTime() >= segment.start && now.getTime() < segment.end);
  const baseRate = getBaseSecondRate(settings, now);
  const dayEnd = normal.reduce((latest, segment) => Math.max(latest, segment.end), 0);
  const dayStart = normal.reduce((earliest, segment) => Math.min(earliest, segment.start), Number.POSITIVE_INFINITY);

  let status = '今天休息';
  if (active?.kind === 'overtime') status = '加班中';
  else if (active?.kind === 'normal') status = now.getHours() < 12 ? '上午上班中' : '下午上班中';
  else if (normal.length && now.getTime() < dayStart) status = '尚未上班';
  else if (normal.length && now.getTime() >= dayEnd) status = '今日已下班';
  else if (normal.length) status = '休息中';

  return {
    status,
    isWorking: Boolean(active),
    currentRate: active ? baseRate * active.multiplier : 0,
    progress: totalSeconds ? Math.min(1, elapsedSeconds / totalSeconds) : 0,
    remainingMs: normal.length ? Math.max(0, dayEnd - now.getTime()) : 0,
    totalSeconds,
    elapsedSeconds,
  };
}

export function formatDuration(milliseconds: number, compact = false): string {
  const totalMinutes = Math.max(0, Math.ceil(milliseconds / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (compact) return hours ? `${hours}时${minutes}分` : `${minutes}分`;
  if (!hours) return `${minutes} 分钟`;
  return `${hours} 小时 ${minutes} 分`;
}
