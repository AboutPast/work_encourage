import { describe, expect, it } from 'vitest';
import { calculatePeriodBalance } from './ledger';
import { defaultData } from './storage';
import type { Expense, Income, Settings } from './types';

const settings: Settings = {
  ...defaultData.settings,
  monthlySalary: 15120,
  includeLunch: true,
  workMode: 'double',
};

function expense(date: string, amount: number): Expense {
  return {
    id: `${date}-${amount}`,
    date,
    amount,
    category: 'food',
    createdAt: `${date}T12:00:00.000Z`,
  };
}

function income(date: string, amount: number): Income {
  return {
    id: `income-${date}-${amount}`,
    date,
    amount,
    category: 'bonus',
    createdAt: `${date}T12:00:00.000Z`,
  };
}

describe('ledger balances', () => {
  const now = new Date(2026, 10, 4, 18, 0, 0);
  const expenses = [
    expense('2026-10-31', 99),
    expense('2026-11-01', 10),
    expense('2026-11-03', 30),
    expense('2026-11-04', 20),
    expense('2026-12-01', 100),
  ];
  const incomes = [
    income('2026-10-31', 500),
    income('2026-11-04', 200),
    income('2026-12-01', 800),
  ];

  it('subtracts today expenses from wages earned so far', () => {
    expect(calculatePeriodBalance('daily', settings, [], expenses, incomes, now)).toEqual({
      salary: 720,
      extraIncome: 200,
      expense: 20,
      balance: 900,
    });
  });

  it('uses Monday as the start of the week', () => {
    expect(calculatePeriodBalance('weekly', settings, [], expenses, incomes, now)).toEqual({
      salary: 2160,
      extraIncome: 200,
      expense: 50,
      balance: 2310,
    });
  });

  it('uses calendar month boundaries and can report a loss', () => {
    const withLargeExpense = [...expenses, expense('2026-11-04', 3000)];
    expect(calculatePeriodBalance('monthly', settings, [], expenses, incomes, now).balance).toBe(2300);
    expect(calculatePeriodBalance('monthly', settings, [], withLargeExpense, incomes, now).balance).toBe(-700);
  });

  it('keeps expenses and extra income at zero when no records exist', () => {
    expect(calculatePeriodBalance('daily', settings, [], [], [], now)).toEqual({
      salary: 720,
      extraIncome: 0,
      expense: 0,
      balance: 720,
    });
  });
});
