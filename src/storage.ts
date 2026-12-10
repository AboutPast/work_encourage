import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type AppData,
  type DayException,
  type ExceptionType,
  type Expense,
  type ExpenseCategory,
  type Income,
  type IncomeCategory,
  type RecordDeletion,
  type Settings,
  type WorkMode,
} from './types';
import { createId } from './id';

const STORAGE_KEY = 'work-encourager-v1';
const STORAGE_OWNER_KEY = `${STORAGE_KEY}:owner`;
const exceptionTypes: ExceptionType[] = ['leave', 'rest', 'extra_work', 'overtime', 'business_trip'];
const workModes: WorkMode[] = ['double', 'single', 'alternate'];

export const defaultData: AppData = {
  settings: {
    monthlySalary: 15000,
    workStart: '09:00',
    workEnd: '18:00',
    lunchStart: '12:00',
    lunchEnd: '13:00',
    includeLunch: true,
    workMode: 'double',
    alternateAnchor: '2026-11-02',
    overtimeMultiplier: 1.5,
  },
  exceptions: [],
  expenses: [],
  incomes: [],
};

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as UnknownRecord
    : {};
}

function isTime(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function validNumber(value: unknown, fallback: number, minimum = 0): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum ? value : fallback;
}

function validString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function recordId(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value : createId();
}

function createdAt(value: unknown, date: string): string {
  return typeof value === 'string' && value ? value : `${date}T00:00:00.000Z`;
}

function syncTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function normalizeDeletions(value: unknown): RecordDeletion[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const { id, updatedAt } = asRecord(item);
    return typeof id === 'string' && id.trim() && syncTimestamp(updatedAt) ? [{ id, updatedAt }] : [];
  });
}

function normalizeSettings(value: unknown): Settings {
  const saved = asRecord(value);
  const settings: Settings = {
    monthlySalary: validNumber(saved.monthlySalary, defaultData.settings.monthlySalary, 0.01),
    workStart: isTime(saved.workStart) ? saved.workStart : defaultData.settings.workStart,
    workEnd: isTime(saved.workEnd) ? saved.workEnd : defaultData.settings.workEnd,
    lunchStart: isTime(saved.lunchStart) ? saved.lunchStart : defaultData.settings.lunchStart,
    lunchEnd: isTime(saved.lunchEnd) ? saved.lunchEnd : defaultData.settings.lunchEnd,
    includeLunch: typeof saved.includeLunch === 'boolean' ? saved.includeLunch : defaultData.settings.includeLunch,
    workMode: workModes.includes(saved.workMode as WorkMode) ? saved.workMode as WorkMode : defaultData.settings.workMode,
    alternateAnchor: isDateKey(saved.alternateAnchor) ? saved.alternateAnchor : defaultData.settings.alternateAnchor,
    overtimeMultiplier: validNumber(saved.overtimeMultiplier, defaultData.settings.overtimeMultiplier, 0.01),
  };
  if (settings.workEnd <= settings.workStart) {
    settings.workStart = defaultData.settings.workStart;
    settings.workEnd = defaultData.settings.workEnd;
  }
  if (settings.lunchEnd <= settings.lunchStart) {
    settings.lunchStart = defaultData.settings.lunchStart;
    settings.lunchEnd = defaultData.settings.lunchEnd;
  }
  return settings;
}

function normalizeExceptions(value: unknown): DayException[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): DayException[] => {
    const saved = asRecord(item);
    if (!isDateKey(saved.date) || !exceptionTypes.includes(saved.type as ExceptionType)
      || !isTime(saved.start) || !isTime(saved.end) || saved.end <= saved.start) return [];
    const exception: DayException = {
      id: recordId(saved.id),
      date: saved.date,
      type: saved.type as ExceptionType,
      start: saved.start,
      end: saved.end,
    };
    if (syncTimestamp(saved.updatedAt)) exception.updatedAt = saved.updatedAt;
    if (typeof saved.paid === 'boolean') exception.paid = saved.paid;
    if (typeof saved.multiplier === 'number' && Number.isFinite(saved.multiplier) && saved.multiplier >= 0.01) {
      exception.multiplier = saved.multiplier;
    }
    if (typeof saved.allowance === 'number' && Number.isFinite(saved.allowance) && saved.allowance >= 0) {
      exception.allowance = saved.allowance;
    }
    if (validString(saved.note)) exception.note = validString(saved.note);
    return [exception];
  });
}

function normalizeExpenses(value: unknown): Expense[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): Expense[] => {
    const saved = asRecord(item);
    if (!isDateKey(saved.date) || typeof saved.amount !== 'number'
      || !Number.isFinite(saved.amount) || saved.amount <= 0) return [];
    const category = EXPENSE_CATEGORIES.includes(saved.category as ExpenseCategory)
      ? saved.category as ExpenseCategory
      : 'other';
    return [{
      id: recordId(saved.id),
      date: saved.date,
      amount: saved.amount,
      category,
      ...(validString(saved.note) ? { note: validString(saved.note) } : {}),
      createdAt: createdAt(saved.createdAt, saved.date),
      ...(syncTimestamp(saved.updatedAt) ? { updatedAt: saved.updatedAt } : {}),
    }];
  });
}

function normalizeIncomes(value: unknown): Income[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): Income[] => {
    const saved = asRecord(item);
    if (!isDateKey(saved.date) || typeof saved.amount !== 'number'
      || !Number.isFinite(saved.amount) || saved.amount <= 0) return [];
    const category = INCOME_CATEGORIES.includes(saved.category as IncomeCategory)
      ? saved.category as IncomeCategory
      : 'other_income';
    return [{
      id: recordId(saved.id),
      date: saved.date,
      amount: saved.amount,
      category,
      ...(validString(saved.note) ? { note: validString(saved.note) } : {}),
      createdAt: createdAt(saved.createdAt, saved.date),
      ...(syncTimestamp(saved.updatedAt) ? { updatedAt: saved.updatedAt } : {}),
    }];
  });
}

function freshDefaultData(): AppData {
  return {
    settings: { ...defaultData.settings },
    exceptions: [],
    expenses: [],
    incomes: [],
  };
}

export function normalizeAppData(value: unknown): AppData {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return freshDefaultData();
  const saved = asRecord(value);
  const deletions = asRecord(saved.deletedRecords);
  const deletedRecords: NonNullable<AppData['deletedRecords']> = {};
  for (const list of ['expenses', 'incomes', 'exceptions'] as const) {
    const records = normalizeDeletions(deletions[list]);
    if (records.length) deletedRecords[list] = records;
  }
  return {
    settings: normalizeSettings(saved.settings),
    ...(syncTimestamp(saved.settingsUpdatedAt) ? { settingsUpdatedAt: saved.settingsUpdatedAt } : {}),
    exceptions: normalizeExceptions(saved.exceptions),
    expenses: normalizeExpenses(saved.expenses),
    incomes: normalizeIncomes(saved.incomes),
    ...(Object.keys(deletedRecords).length ? { deletedRecords } : {}),
  };
}

export interface LocalAppState {
  data: AppData;
  lastSync?: { account: string; at: number; version?: string };
  revision: number;
  syncedRevision: number;
}

export function readStoredAppState(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function loadAppState(raw: string | null): LocalAppState {
  try {
    const saved = asRecord(raw ? JSON.parse(raw) : null);
    const sync = asRecord(saved.cloudSync);
    const lastSync = typeof sync.account === 'string' && syncTimestamp(sync.at)
      ? { account: sync.account, at: sync.at, version: validString(sync.version) || undefined }
      : undefined;
    const data = normalizeAppData(saved);
    const hasLocalData = data.expenses.length || data.incomes.length || data.exceptions.length
      || data.settingsUpdatedAt || data.deletedRecords
      || JSON.stringify(data.settings) !== JSON.stringify(defaultData.settings);
    const revision = syncTimestamp(sync.revision) ? sync.revision
      : Number(sync.pending === true || (!lastSync && !!hasLocalData));
    const syncedRevision = syncTimestamp(sync.syncedRevision) && sync.syncedRevision <= revision
      ? sync.syncedRevision
      : (lastSync && sync.pending === false && sync.revision === undefined ? revision : 0);
    return { data, lastSync, revision, syncedRevision };
  } catch {
    return { data: freshDefaultData(), revision: 0, syncedRevision: 0 };
  }
}

export function saveAppState(key: string, { data, lastSync, revision, syncedRevision }: LocalAppState): string | null {
  try {
    const serialized = JSON.stringify({
      ...data,
      cloudSync: { ...lastSync, revision, syncedRevision },
    });
    localStorage.setItem(key, serialized);
    return serialized;
  } catch {
    return null;
  }
}

export function openAppStorage(account?: string) {
  const legacyRaw = readStoredAppState(STORAGE_KEY);
  const legacy = loadAppState(legacyRaw);
  const owner = readStoredAppState(STORAGE_OWNER_KEY) ?? legacy.lastSync?.account;
  const key = account ? `${STORAGE_KEY}:account:${encodeURIComponent(account)}` : `${STORAGE_KEY}:guest`;
  const raw = readStoredAppState(key);
  if (raw !== null || (owner && owner !== account)) {
    return { key, raw, local: loadAppState(raw) };
  }
  if (account && !owner) {
    try {
      // Keep the original snapshot in place so assigning it to an account does not duplicate it.
      localStorage.setItem(STORAGE_OWNER_KEY, account);
    } catch {
      return { key, raw, local: legacy };
    }
  }
  return { key: STORAGE_KEY, raw: legacyRaw, local: legacy };
}
