import { useState, type FormEvent } from 'react';
import {
  Award,
  BadgePercent,
  BriefcaseBusiness,
  BusFront,
  CircleDollarSign,
  Dumbbell,
  Gamepad2,
  Gift,
  GraduationCap,
  HandCoins,
  HeartPulse,
  House,
  MoreHorizontal,
  Pencil,
  PiggyBank,
  ReceiptText,
  ShoppingBasket,
  Smartphone,
  Ticket,
  TrendingUp,
  Trash2,
  Utensils,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { formatMoney } from '../format';
import { createId } from '../id';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type Expense,
  type ExpenseCategory,
  type Income,
  type IncomeCategory,
} from '../types';
import { Modal } from './Modal';

type EntryKind = 'expense' | 'income';
type EntryCategory = ExpenseCategory | IncomeCategory;
export type LedgerItem = { kind: 'expense'; record: Expense } | { kind: 'income'; record: Income };

export const expenseCategoryDetails: Record<ExpenseCategory, { label: string; icon: LucideIcon }> = {
  food: { label: '饮食', icon: Utensils },
  entertainment: { label: '娱乐', icon: Gamepad2 },
  sports: { label: '运动', icon: Dumbbell },
  daily_necessities: { label: '生活用品', icon: ShoppingBasket },
  gifts: { label: '送礼', icon: Gift },
  digital: { label: '数码', icon: Smartphone },
  repairs: { label: '维修', icon: Wrench },
  work: { label: '工作', icon: BriefcaseBusiness },
  transport: { label: '交通', icon: BusFront },
  housing: { label: '住房', icon: House },
  medical: { label: '医疗', icon: HeartPulse },
  education: { label: '学习', icon: GraduationCap },
  other: { label: '其他', icon: MoreHorizontal },
};

export const incomeCategoryDetails: Record<IncomeCategory, { label: string; icon: LucideIcon }> = {
  bonus: { label: '奖金', icon: Award },
  lottery: { label: '彩票', icon: Ticket },
  found_money: { label: '捡到钱', icon: HandCoins },
  cashback: { label: '返利', icon: BadgePercent },
  red_packet: { label: '红包', icon: Gift },
  part_time: { label: '兼职', icon: BriefcaseBusiness },
  investment: { label: '理财', icon: TrendingUp },
  reimbursement: { label: '报销', icon: ReceiptText },
  other_income: { label: '其他收入', icon: CircleDollarSign },
};

export function getItemDetails(item: LedgerItem) {
  if (item.kind === 'income') {
    return incomeCategoryDetails[item.record.category] ?? incomeCategoryDetails.other_income;
  }
  return expenseCategoryDetails[item.record.category] ?? expenseCategoryDetails.other;
}

interface LedgerEntryRowProps {
  item: LedgerItem;
  visible: boolean;
  onEdit: (item: LedgerItem) => void;
  onDelete: (item: LedgerItem) => void;
}

export function LedgerEntryRow({ item, visible, onEdit, onDelete }: LedgerEntryRowProps) {
  const { label, icon: Icon } = getItemDetails(item);
  const typeLabel = item.kind === 'income' ? '收入' : '支出';
  const amount = formatMoney(item.record.amount, visible);

  function remove() {
    if (window.confirm(`确定删除 ${item.record.date} 的${label}${typeLabel}吗？`)) {
      onDelete(item);
    }
  }

  return (
    <article className={`expense-item ${item.kind}`}>
      <span className="expense-category-icon" aria-hidden="true"><Icon size={20} /></span>
      <div className="expense-content">
        <strong>{label}</strong>
        {item.record.note && <small>{item.record.note}</small>}
      </div>
      <strong className="expense-amount" aria-label={`${typeLabel} ${amount}`}>
        {item.kind === 'income' ? '+' : '−'}{amount}
      </strong>
      <div className="expense-actions">
        <button type="button" className="icon-button small" aria-label={`编辑${label}${typeLabel}`} onClick={() => onEdit(item)}>
          <Pencil size={15} aria-hidden="true" />
        </button>
        <button type="button" className="icon-button small danger" aria-label={`删除${label}${typeLabel}`} onClick={remove}>
          <Trash2 size={15} aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}

interface EntryDraft {
  id: string;
  kind: EntryKind;
  date: string;
  amount: string;
  category: EntryCategory;
  note: string;
  createdAt: string;
}

function createDraft(date: string): EntryDraft {
  return {
    id: '',
    kind: 'expense',
    date,
    amount: '',
    category: 'food',
    note: '',
    createdAt: '',
  };
}

interface LedgerEntryModalProps {
  date: string;
  item?: LedgerItem;
  onSave: (item: LedgerItem) => void;
  onClose: () => void;
}

export function LedgerEntryModal({ date, item, onSave, onClose }: LedgerEntryModalProps) {
  const [draft, setDraft] = useState<EntryDraft>(() => item ? {
    ...item.record,
    kind: item.kind,
    amount: String(item.record.amount),
    note: item.record.note ?? '',
  } : createDraft(date));
  const [error, setError] = useState('');

  function changeKind(kind: EntryKind) {
    if (draft.id) return;
    setDraft({ ...draft, kind, category: kind === 'expense' ? 'food' : 'bonus' });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const rawAmount = draft.amount.trim().replace(',', '.');
    const amount = Number(rawAmount);
    if (!draft.date) return setError('请选择记录日期。');
    if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(rawAmount) || !Number.isFinite(amount) || amount <= 0) {
      return setError('请输入大于 0 的金额，最多保留两位小数。');
    }

    const record = {
      id: draft.id || createId(),
      date: draft.date,
      amount: Math.round(amount * 100) / 100,
      note: draft.note.trim() || undefined,
      createdAt: draft.createdAt || new Date().toISOString(),
    };
    if (draft.kind === 'expense') {
      onSave({ kind: draft.kind, record: { ...record, category: draft.category as ExpenseCategory } });
    } else {
      onSave({ kind: draft.kind, record: { ...record, category: draft.category as IncomeCategory } });
    }
  }

  return (
    <Modal
      title={draft.id ? `编辑${draft.kind === 'income' ? '收入' : '支出'}` : `记一笔${draft.kind === 'income' ? '收入' : '支出'}`}
      description="选择实际发生日期，日、周、月盈亏会自动更新。"
      onClose={onClose}
      wide
    >
      <form className="settings-form ledger-form" onSubmit={submit}>
        <fieldset className="field entry-type-field">
          <legend>记录类型</legend>
          <div className="entry-type-options">
            <label className={`entry-type-option ${draft.kind === 'expense' ? 'selected' : ''}`}>
              <input type="radio" name="entry-kind" value="expense" checked={draft.kind === 'expense'} onChange={() => changeKind('expense')} disabled={Boolean(draft.id)} />
              <ReceiptText size={18} aria-hidden="true" />
              <span>支出</span>
            </label>
            <label className={`entry-type-option ${draft.kind === 'income' ? 'selected' : ''}`}>
              <input type="radio" name="entry-kind" value="income" checked={draft.kind === 'income'} onChange={() => changeKind('income')} disabled={Boolean(draft.id)} />
              <PiggyBank size={18} aria-hidden="true" />
              <span>收入</span>
            </label>
          </div>
        </fieldset>

        <div className="form-grid two-columns">
          <label className="field">
            <span>{draft.kind === 'income' ? '收入日期' : '消费日期'}</span>
            <input type="date" value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} required />
          </label>
          <label className="field">
            <span>{draft.kind === 'income' ? '收入金额（元）' : '消费金额（元）'}</span>
            <input
              type="text"
              inputMode="decimal"
              value={draft.amount}
              onChange={(event) => setDraft({ ...draft, amount: event.target.value })}
              placeholder="0.00"
              autoFocus
              required
            />
          </label>
        </div>

        <fieldset className="field category-field">
          <legend>{draft.kind === 'income' ? '收入类别' : '消费类别'}</legend>
          <div className="category-options">
            {(draft.kind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((category) => {
              const details = draft.kind === 'income'
                ? incomeCategoryDetails[category as IncomeCategory]
                : expenseCategoryDetails[category as ExpenseCategory];
              const Icon = details.icon;
              return (
                <label className={`category-option ${draft.category === category ? 'selected' : ''}`} key={category}>
                  <input
                    type="radio"
                    name="entry-category"
                    value={category}
                    checked={draft.category === category}
                    onChange={() => setDraft({ ...draft, category })}
                  />
                  <Icon size={18} aria-hidden="true" />
                  <span>{details.label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <label className="field">
          <span>备注（选填）</span>
          <input
            type="text"
            maxLength={30}
            value={draft.note}
            onChange={(event) => setDraft({ ...draft, note: event.target.value })}
            placeholder={draft.kind === 'income' ? '例如：项目奖金、活动返利' : '例如：和同事午餐、地铁通勤'}
          />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={onClose}>取消</button>
          <button type="submit" className="button primary">{draft.id ? '保存修改' : `保存${draft.kind === 'income' ? '收入' : '支出'}`}</button>
        </div>
      </form>
    </Modal>
  );
}
