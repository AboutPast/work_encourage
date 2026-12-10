import { describe, expect, it } from 'vitest';
import { BACKUP_FORMAT, createDataBackup, parseDataBackup } from './dataTransfer';
import { defaultData } from './storage';
import type { AppData } from './types';

const data: AppData = {
  settings: { ...defaultData.settings, monthlySalary: 18000, workMode: 'single' },
  exceptions: [{
    id: 'overtime-1',
    date: '2026-11-04',
    type: 'overtime',
    start: '19:00',
    end: '21:00',
    multiplier: 2,
  }],
  expenses: [{
    id: 'expense-1',
    date: '2026-11-04',
    amount: 35.5,
    category: 'food',
    note: '晚餐',
    createdAt: '2026-11-04T10:00:00.000Z',
  }],
  incomes: [{
    id: 'income-1',
    date: '2026-11-05',
    amount: 200,
    category: 'bonus',
    note: '项目奖金',
    createdAt: '2026-11-05T10:00:00.000Z',
  }],
};

describe('JSON data transfer', () => {
  it('round-trips all current data through a versioned backup', () => {
    const parsedText = JSON.parse(createDataBackup(data));
    expect(parsedText.format).toBe(BACKUP_FORMAT);
    expect(parsedText.version).toBe(1);
    expect(parseDataBackup(JSON.stringify(parsedText))).toEqual(data);
  });

  it('accepts legacy raw data with goals and without ledger fields', () => {
    const legacy = {
      settings: { monthlySalary: 20000, workMode: 'double' },
      exceptions: [],
      goals: { daily: { name: '旧目标', targetAmount: 100 } },
    };
    const restored = parseDataBackup(JSON.stringify(legacy));
    expect(restored.settings.monthlySalary).toBe(20000);
    expect(restored.settings.workStart).toBe(defaultData.settings.workStart);
    expect(restored.expenses).toEqual([]);
    expect(restored.incomes).toEqual([]);
    expect('goals' in restored).toBe(false);
  });

  it('accepts early expense data without incomes or createdAt', () => {
    const restored = parseDataBackup(JSON.stringify({
      expenses: [{ id: 'old-expense', date: '2026-10-01', amount: 18, category: 'food' }],
    }));
    expect(restored.expenses).toHaveLength(1);
    expect(restored.expenses[0].createdAt).toBe('2026-10-01T00:00:00.000Z');
    expect(restored.incomes).toEqual([]);
  });

  it('maps unknown ledger categories to other', () => {
    const restored = parseDataBackup(JSON.stringify({
      expenses: [{ date: '2026-10-01', amount: 18, category: 'legacy-category' }],
      incomes: [{ date: '2026-10-01', amount: 20, category: 'legacy-income' }],
    }));
    expect(restored.expenses[0].category).toBe('other');
    expect(restored.incomes[0].category).toBe('other_income');
  });

  it('rejects invalid JSON, unrelated files and unsupported versions', () => {
    expect(() => parseDataBackup('not-json')).toThrow('有效的 JSON');
    expect(() => parseDataBackup('{"hello":"world"}')).toThrow('没有可识别');
    expect(() => parseDataBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 99, data }))).toThrow('版本不受支持');
  });
});
