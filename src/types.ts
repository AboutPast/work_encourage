export type WorkMode = 'double' | 'single' | 'alternate';
export type Period = 'daily' | 'weekly' | 'monthly';
export type ExceptionType = 'leave' | 'rest' | 'extra_work' | 'overtime' | 'business_trip';

export interface Settings {
  monthlySalary: number;
  workStart: string;
  workEnd: string;
  lunchStart: string;
  lunchEnd: string;
  includeLunch: boolean;
  workMode: WorkMode;
  alternateAnchor: string;
  overtimeMultiplier: number;
}

export interface DayException {
  id: string;
  updatedAt?: number;
  date: string;
  type: ExceptionType;
  start: string;
  end: string;
  paid?: boolean;
  multiplier?: number;
  allowance?: number;
  note?: string;
}

export const EXPENSE_CATEGORIES = [
  'food',
  'entertainment',
  'sports',
  'daily_necessities',
  'gifts',
  'digital',
  'repairs',
  'work',
  'transport',
  'housing',
  'medical',
  'education',
  'other',
] as const;

export type ExpenseCategory = typeof EXPENSE_CATEGORIES[number];

export interface Expense {
  id: string;
  updatedAt?: number;
  date: string;
  amount: number;
  category: ExpenseCategory;
  note?: string;
  createdAt: string;
}

export const INCOME_CATEGORIES = [
  'bonus',
  'lottery',
  'found_money',
  'cashback',
  'red_packet',
  'part_time',
  'investment',
  'reimbursement',
  'other_income',
] as const;

export type IncomeCategory = typeof INCOME_CATEGORIES[number];

export interface Income {
  id: string;
  updatedAt?: number;
  date: string;
  amount: number;
  category: IncomeCategory;
  note?: string;
  createdAt: string;
}

export type RecordList = 'exceptions' | 'expenses' | 'incomes';

export interface RecordDeletion {
  id: string;
  updatedAt: number;
}

export interface AppData {
  settings: Settings;
  settingsUpdatedAt?: number;
  exceptions: DayException[];
  expenses: Expense[];
  incomes: Income[];
  deletedRecords?: Partial<Record<RecordList, RecordDeletion[]>>;
}

export interface TimeRange {
  start: number;
  end: number;
}

export interface PaidSegment extends TimeRange {
  kind: 'normal' | 'overtime';
  multiplier: number;
}

export interface Earnings {
  total: number;
  normal: number;
  overtime: number;
  allowance: number;
}
