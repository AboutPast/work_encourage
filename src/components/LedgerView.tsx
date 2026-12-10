import { useEffect, useMemo, useRef, useState } from 'react';
import { PieChart, Plus, ReceiptText } from 'lucide-react';
import { formatMoney } from '../format';
import { calculatePeriodBalance } from '../ledger';
import { addDays, fromDateKey, getPeriodBounds, toDateKey } from '../salaryEngine';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, type DayException, type Expense, type Income, type Period, type Settings } from '../types';
import { expenseCategoryDetails, incomeCategoryDetails, LedgerEntryModal, LedgerEntryRow, type LedgerItem } from './LedgerEntry';
import { LedgerChart } from './LedgerChart';

const periodDetails: Record<Period, { title: string; caption: string }> = {
  daily: { title: '本日盈亏', caption: '今日 0 点至今' },
  weekly: { title: '本周盈亏', caption: '周一至今 · 含本周全部记录' },
  monthly: { title: '本月盈亏', caption: '本月 1 日至今 · 含本月全部记录' },
};

interface LedgerViewProps {
  settings: Settings;
  exceptions: DayException[];
  expenses: Expense[];
  incomes: Income[];
  now: Date;
  visible: boolean;
  onTogglePrivacy: () => void;
  onSaveExpense: (expense: Expense) => void;
  onDeleteExpense: (id: string) => void;
  onSaveIncome: (income: Income) => void;
  onDeleteIncome: (id: string) => void;
}

function formatSignedMoney(amount: number, visible: boolean): string {
  if (!visible) return '¥ ****';
  const sign = amount > 0 ? '+' : amount < 0 ? '−' : '';
  return `${sign}${formatMoney(Math.abs(amount), true)}`;
}

function formatGroupDate(dateKey: string, todayKey: string): string {
  const date = fromDateKey(dateKey).toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });
  return dateKey === todayKey ? `今天 · ${date}` : date;
}

export function LedgerView({
  settings,
  exceptions,
  expenses,
  incomes,
  now,
  visible,
  onTogglePrivacy,
  onSaveExpense,
  onDeleteExpense,
  onSaveIncome,
  onDeleteIncome,
}: LedgerViewProps) {
  const [editor, setEditor] = useState<{ date: string; item?: LedgerItem } | null>(null);
  const [chartOpen, setChartOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const todayKey = toDateKey(now);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [endDate, setEndDate] = useState<string>();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const categoryInput = useRef<HTMLSelectElement>(null);
  const keyword = query.trim().toLowerCase();
  const hasFilters = Boolean(category || keyword);
  const isRange = endDate !== undefined;
  const lastDate = endDate ?? selectedDate;
  const datesValid = Boolean(selectedDate && lastDate && selectedDate <= lastDate);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const chartItems = useMemo(() => {
    if (!datesValid) return [];
    const entries: LedgerItem[] = [
      ...expenses.map((record): LedgerItem => ({ kind: 'expense', record })),
      ...incomes.map((record): LedgerItem => ({ kind: 'income', record })),
    ];
    return entries
      .filter(({ record }) => record.date >= selectedDate && record.date <= lastDate
        && (!keyword || record.note?.toLowerCase().includes(keyword)))
      .sort((a, b) => b.record.date.localeCompare(a.record.date)
        || b.record.createdAt.localeCompare(a.record.createdAt));
  }, [expenses, incomes, datesValid, selectedDate, lastDate, keyword]);

  const { groups, count, totalIncome, totalExpense } = useMemo(() => {
    const groups: Array<{ date: string; items: LedgerItem[] }> = [];
    let count = 0;
    let totalIncome = 0;
    let totalExpense = 0;
    for (const item of chartItems) {
      if (category && item.record.category !== category) continue;
      count++;
      const current = groups.at(-1);
      if (current?.date === item.record.date) current.items.push(item);
      else groups.push({ date: item.record.date, items: [item] });
      if (item.kind === 'income') totalIncome += item.record.amount;
      else totalExpense += item.record.amount;
    }
    return { groups, count, totalIncome, totalExpense };
  }, [chartItems, category]);

  function selectPeriod(period: 'weekly' | 'monthly', date = now) {
    const { start, end } = getPeriodBounds(period, date);
    setSelectedDate(toDateKey(new Date(start)));
    setEndDate(toDateKey(addDays(new Date(end), -1)));
  }

  function clearFilters() {
    setCategory('');
    setQuery('');
  }

  function openCreate() {
    setEditor({ date: isRange ? todayKey : selectedDate || todayKey });
  }

  function saveEntry(item: LedgerItem) {
    if (item.kind === 'expense') onSaveExpense(item.record);
    else onSaveIncome(item.record);
    setNotice(editor?.item ? '记录已更新' : '这一笔记好了');
    if (!isRange) setSelectedDate(item.record.date);
    setEditor(null);
  }

  function remove(item: LedgerItem) {
    if (item.kind === 'income') onDeleteIncome(item.record.id);
    else onDeleteExpense(item.record.id);
    setNotice(item.kind === 'income' ? '收入记录已删除' : '支出记录已删除');
  }

  return (
    <main className="page ledger-page" id="main-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">MINDFUL MONEY</span>
          <h1>认真赚钱，记录每笔收支</h1>
          <p>工资自动累计，额外收入与日常支出由你记录，盈亏结果一目了然。</p>
        </div>
        <button type="button" className="button primary" onClick={openCreate}>
          <Plus size={18} aria-hidden="true" /> 记一笔
        </button>
      </div>

      <section className="balance-grid" aria-label="收支统计">
        {(['daily', 'weekly', 'monthly'] as const).map((period) => {
          const summary = calculatePeriodBalance(period, settings, exceptions, expenses, incomes, now);
          const state = summary.balance > 0 ? 'positive' : summary.balance < 0 ? 'negative' : 'neutral';
          const stateLabel = state === 'positive' ? '盈余' : state === 'negative' ? '亏损' : '持平';
          return (
            <article className={`balance-card ${state}`} key={period}>
              <div className="balance-card-heading">
                <h2>{periodDetails[period].title}</h2>
                <span className="balance-state">{stateLabel}</span>
              </div>
              <strong className="balance-amount">{formatSignedMoney(summary.balance, visible)}</strong>
              <p className="balance-caption">{periodDetails[period].caption}</p>
              <dl className="balance-breakdown">
                <div>
                  <dt>已赚工资</dt>
                  <dd>{formatMoney(summary.salary, visible)}</dd>
                </div>
                <div>
                  <dt>额外收入</dt>
                  <dd>+{formatMoney(summary.extraIncome, visible)}</dd>
                </div>
                <div>
                  <dt>记录支出</dt>
                  <dd>−{formatMoney(summary.expense, visible)}</dd>
                </div>
              </dl>
            </article>
          );
        })}
      </section>

      <p className="ledger-rule">盈亏 = 当前已赚工资 + 额外收入 − 已记录支出；工资无需重复记账。</p>

      <section className="expense-ledger" aria-labelledby="expense-list-title">
        <header className="expense-ledger-header">
          <div>
            <span className="eyebrow">YOUR RECORDS</span>
            <h2 id="expense-list-title">收支明细</h2>
          </div>
          <div className="expense-ledger-tools">
            <button
              type="button"
              className="button secondary ledger-chart-button"
              aria-haspopup="dialog"
              disabled={!datesValid}
              onClick={() => setChartOpen(true)}
            >
              <PieChart size={17} aria-hidden="true" /> 饼状图
            </button>
            <div className={isRange ? 'ledger-date-inputs range' : 'ledger-date-inputs'}>
              <label className="field ledger-date-field">
                <span>{isRange ? '开始日期' : '查看日期'}</span>
                <input type="date" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} required />
              </label>
              {isRange && (
                <label className="field ledger-date-field">
                  <span>结束日期</span>
                  <input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} required />
                </label>
              )}
            </div>
            <div className="ledger-date-shortcuts">
              {!isRange && (
                <button type="button" className="button secondary" onClick={() => setEndDate(selectedDate || todayKey)}>选择日期范围</button>
              )}
              <button type="button" className="button secondary" onClick={() => selectPeriod('weekly')}>本周</button>
              <button type="button" className="button secondary" onClick={() => selectPeriod('monthly')}>本月</button>
              <button type="button" className="button secondary" onClick={() => (
                selectPeriod('monthly', new Date(now.getFullYear(), now.getMonth() - 1, 1))
              )}>上月</button>
              {(isRange || selectedDate !== todayKey) && (
                <button type="button" className="text-button" onClick={() => {
                  setSelectedDate(todayKey);
                  setEndDate(undefined);
                }}>回到今天</button>
              )}
            </div>
          </div>
        </header>

        <div className="ledger-filters">
          <label className="field">
            <span>搜索备注</span>
            <input type="search" placeholder="输入关键词" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <label className="field">
            <span>分类筛选</span>
            <select ref={categoryInput} value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">全部分类</option>
              <optgroup label="支出">
                {EXPENSE_CATEGORIES.map((key) => (
                  <option key={key} value={key}>{expenseCategoryDetails[key].label}</option>
                ))}
              </optgroup>
              <optgroup label="收入">
                {INCOME_CATEGORIES.map((key) => (
                  <option key={key} value={key}>{incomeCategoryDetails[key].label}</option>
                ))}
              </optgroup>
            </select>
          </label>
          {hasFilters && <button type="button" className="text-button" onClick={clearFilters}>清除筛选</button>}
        </div>

        {datesValid && (
          <div className="ledger-totals" role="status">
            <span className="ledger-record-count">{count} 笔记录</span>
            <dl>
              <div><dt>收入合计</dt><dd>{formatMoney(totalIncome, visible)}</dd></div>
              <div><dt>支出合计</dt><dd>{formatMoney(totalExpense, visible)}</dd></div>
              <div><dt>净收支</dt><dd>{formatSignedMoney(Number((totalIncome - totalExpense).toFixed(2)), visible)}</dd></div>
            </dl>
          </div>
        )}

        {!datesValid ? (
          <p className="ledger-date-error" role="alert">
            {selectedDate && lastDate ? '结束日期不能早于开始日期。' : '请选择日期。'}
          </p>
        ) : groups.length === 0 && hasFilters ? (
          <div className="expense-empty">
            <h3>没有符合筛选条件的记录</h3>
            <p>可以调整日期、分类或备注关键词。</p>
            <button type="button" className="button secondary" onClick={clearFilters}>查看所选日期的全部记录</button>
          </div>
        ) : groups.length === 0 ? (
          <div className="expense-empty">
            <span className="expense-empty-icon" aria-hidden="true"><ReceiptText size={30} /></span>
            <h3>还没有收支记录</h3>
            <p>所选日期没有记录，可以记一笔，或切换日期查看其他收支。</p>
            <button type="button" className="button secondary" onClick={openCreate}>
              <Plus size={17} aria-hidden="true" /> 记下第一笔
            </button>
          </div>
        ) : (
          <div className="expense-groups">
            {groups.map((group) => {
              const dayIncome = group.items.reduce((sum, item) =>
                sum + (item.kind === 'income' ? item.record.amount : 0), 0);
              const dayExpense = group.items.reduce((sum, item) =>
                sum + (item.kind === 'expense' ? item.record.amount : 0), 0);
              return (
                <section className="expense-day-group" key={group.date} aria-label={`${group.date}收支记录`}>
                  <header>
                    <h3>{formatGroupDate(group.date, todayKey)}</h3>
                    <span>收入 {formatMoney(dayIncome, visible)} · 支出 {formatMoney(dayExpense, visible)}</span>
                  </header>
                  <div className="expense-items">
                    {group.items.map((item) => (
                      <LedgerEntryRow
                        key={`${item.kind}-${item.record.id}`}
                        item={item}
                        visible={visible}
                        onEdit={(entry) => setEditor({ date: entry.record.date, item: entry })}
                        onDelete={remove}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </section>

      {editor && (
        <LedgerEntryModal date={editor.date} item={editor.item} onSave={saveEntry} onClose={() => setEditor(null)} />
      )}
      {chartOpen && datesValid && (
        <LedgerChart
          items={chartItems}
          dateRange={selectedDate === lastDate ? selectedDate : `${selectedDate} 至 ${lastDate}`}
          visible={visible}
          onTogglePrivacy={onTogglePrivacy}
          onSelectCategory={(next) => {
            setCategory(next);
            setChartOpen(false);
            requestAnimationFrame(() => categoryInput.current?.focus());
          }}
          onClose={() => setChartOpen(false)}
        />
      )}

      {notice && <div className="toast" role="status">{notice}</div>}
    </main>
  );
}
