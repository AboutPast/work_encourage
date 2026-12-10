import { calculatePeriodEarnings, getPeriodBounds, toDateKey } from './salaryEngine';
import type { DayException, Expense, Income, Period, Settings } from './types';

export interface PeriodBalance {
  salary: number;
  extraIncome: number;
  expense: number;
  balance: number;
}

export function calculatePeriodBalance(
  period: Period,
  settings: Settings,
  exceptions: DayException[],
  expenses: Expense[],
  incomes: Income[],
  now: Date,
): PeriodBalance {
  const bounds = getPeriodBounds(period, now);
  const startKey = toDateKey(new Date(bounds.start));
  const endKey = toDateKey(new Date(bounds.end));
  const inPeriod = (item: Expense | Income) => item.date >= startKey && item.date < endKey;
  const salary = calculatePeriodEarnings(period, settings, exceptions, now).total;
  const extraIncome = incomes.filter(inPeriod).reduce((sum, item) => sum + item.amount, 0);
  const expense = expenses.filter(inPeriod).reduce((sum, item) => sum + item.amount, 0);

  return { salary, extraIncome, expense, balance: salary + extraIncome - expense };
}
