import { useMemo, useState, type FormEvent } from 'react';
import {
  BriefcaseBusiness,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { addDays, fromDateKey, getDayTimeline, isScheduledWorkday, toDateKey } from '../salaryEngine';
import { createId } from '../id';
import { formatMoney, formatMonth } from '../format';
import { stopNumberStepKeys, stopNumberWheel } from '../numberInput';
import type { DayException, ExceptionType, Expense, Income, Settings } from '../types';
import { LedgerEntryModal, LedgerEntryRow, type LedgerItem } from './LedgerEntry';

const typeLabels: Record<ExceptionType, string> = {
  leave: '请假',
  rest: '调休',
  extra_work: '补班',
  overtime: '加班',
  business_trip: '出差',
};

const typeShortLabels: Record<ExceptionType, string> = {
  leave: '假',
  rest: '休',
  extra_work: '补',
  overtime: '加',
  business_trip: '差',
};

interface CalendarViewProps {
  settings: Settings;
  exceptions: DayException[];
  expenses: Expense[];
  incomes: Income[];
  now: Date;
  visible: boolean;
  onUpsert: (exception: DayException) => void;
  onDelete: (id: string) => void;
  onSaveExpense: (expense: Expense) => void;
  onSaveIncome: (income: Income) => void;
  onDeleteExpense: (id: string) => void;
  onDeleteIncome: (id: string) => void;
}

function createDraft(date: string, settings: Settings, type: ExceptionType = 'leave'): DayException {
  return {
    id: '',
    date,
    type,
    start: type === 'overtime' ? settings.workEnd : settings.workStart,
    end: type === 'overtime' ? '21:00' : settings.workEnd,
    paid: false,
    multiplier: settings.overtimeMultiplier,
    allowance: 100,
    note: '',
  };
}

export function CalendarView({
  settings, exceptions, expenses, incomes, now, visible, onUpsert, onDelete, onSaveExpense, onSaveIncome,
  onDeleteExpense, onDeleteIncome,
}: CalendarViewProps) {
  const todayKey = toDateKey(now);
  const [month, setMonth] = useState(new Date(now.getFullYear(), now.getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [draft, setDraft] = useState<DayException | null>(null);
  const [activePanel, setActivePanel] = useState<'ledger' | 'schedule'>('ledger');
  const [ledgerEditor, setLedgerEditor] = useState<{ item?: LedgerItem } | null>(null);
  const [error, setError] = useState('');

  const days = useMemo(() => {
    const offset = (month.getDay() + 6) % 7;
    const gridStart = addDays(month, -offset);
    return Array.from({ length: 42 }, (_, index) => {
      const date = addDays(gridStart, index);
      const key = toDateKey(date);
      const adjustments = exceptions.filter((exception) => exception.date === key);
      const types = [...new Set(adjustments.map(({ type }) => type))];
      // Paid leave counts toward salary, but removes work time from the calendar.
      const scheduleAdjustments = adjustments.map((exception) =>
        exception.type === 'leave' && exception.paid ? { ...exception, paid: false } : exception);
      const isWorkday = types.includes('business_trip') || getDayTimeline(key, settings, scheduleAdjustments).length > 0;
      return { date, key, adjustments, types, isWorkday };
    });
  }, [month, exceptions, settings]);

  const ledgerByDate = useMemo(() => {
    const result = new Map<string, LedgerItem[]>();
    const entries: LedgerItem[] = [
      ...expenses.map((record): LedgerItem => ({ kind: 'expense', record })),
      ...incomes.map((record): LedgerItem => ({ kind: 'income', record })),
    ];
    for (const entry of entries) {
      const date = entry.record.date;
      const items = result.get(date);
      if (items) items.push(entry);
      else result.set(date, [entry]);
    }
    for (const items of result.values()) {
      items.sort((a, b) => b.record.createdAt.localeCompare(a.record.createdAt));
    }
    return result;
  }, [expenses, incomes]);

  const selectedExceptions = exceptions
    .filter((exception) => exception.date === selectedDate)
    .sort((a, b) => a.start.localeCompare(b.start));
  const selectedHasDefaultSchedule = isScheduledWorkday(selectedDate, settings);
  const selectedEntries = ledgerByDate.get(selectedDate) ?? [];
  const selectedIncome = selectedEntries.reduce((sum, item) => sum + (item.kind === 'income' ? item.record.amount : 0), 0);
  const selectedExpense = selectedEntries.reduce((sum, item) => sum + (item.kind === 'expense' ? item.record.amount : 0), 0);

  function selectDate(date: Date) {
    setSelectedDate(toDateKey(date));
    setDraft(null);
    setError('');
    if (date.getMonth() !== month.getMonth() || date.getFullYear() !== month.getFullYear()) {
      setMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    }
  }

  function saveEntry(item: LedgerItem) {
    if (item.kind === 'expense') onSaveExpense(item.record);
    else onSaveIncome(item.record);
    if (item.record.date !== selectedDate) selectDate(fromDateKey(item.record.date));
    setLedgerEditor(null);
  }

  function removeEntry(item: LedgerItem) {
    if (item.kind === 'income') onDeleteIncome(item.record.id);
    else onDeleteExpense(item.record.id);
  }

  function openScheduleEditor() {
    setDraft(createDraft(selectedDate, settings));
    setError('');
  }

  function changeType(type: ExceptionType) {
    if (!draft) return;
    const defaults = createDraft(draft.date, settings, type);
    setDraft({ ...draft, type, start: defaults.start, end: defaults.end });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    if (draft.end <= draft.start) return setError('结束时间需要晚于开始时间。跨零点请拆成两天记录。');
    if (draft.type === 'overtime' && (draft.multiplier ?? 0) <= 0) return setError('加班倍率需要大于 0。');
    if (draft.type === 'business_trip' && (draft.allowance ?? 0) < 0) return setError('出差补贴不能小于 0。');
    onUpsert({ ...draft, id: draft.id || createId(), note: draft.note?.trim() });
    setDraft(null);
    setError('');
  }

  function remove(exception: DayException) {
    if (window.confirm(`确定删除 ${exception.date} 的${typeLabels[exception.type]}记录吗？`)) {
      onDelete(exception.id);
      if (draft?.id === exception.id) setDraft(null);
    }
  }

  return (
    <main className="page calendar-page" id="main-content">
      <div className="page-heading calendar-heading">
        <div>
          <span className="eyebrow">YOUR SCHEDULE</span>
          <h1>日历与时段调整</h1>
          <p>默认排班自动执行，只需要记录不一样的那一天。</p>
        </div>
      </div>

      <div className="calendar-layout">
        <section className="calendar-card" aria-label="排班月历">
          <header className="calendar-toolbar">
            <button
              type="button"
              className="icon-button"
              aria-label="上个月"
              onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
            >
              <ChevronLeft size={21} aria-hidden="true" />
            </button>
            <h2>{formatMonth(month)}</h2>
            <div>
              <button type="button" className="text-button today-button" onClick={() => selectDate(now)}>今天</button>
              <button
                type="button"
                className="icon-button"
                aria-label="下个月"
                onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
              >
                <ChevronRight size={21} aria-hidden="true" />
              </button>
            </div>
          </header>
          <div className="calendar-weekdays" aria-hidden="true">
            {['一', '二', '三', '四', '五', '六', '日'].map((day) => <span key={day}>周{day}</span>)}
          </div>
          <div className="calendar-grid">
            {days.map(({ date, key, adjustments, types, isWorkday }) => {
              const outside = date.getMonth() !== month.getMonth();
              const entryCount = ledgerByDate.get(key)?.length ?? 0;
              const hasRecords = entryCount > 0 || adjustments.length > 0;
              return (
                <button
                  type="button"
                  key={key}
                  className={`calendar-day ${outside ? 'outside' : ''} ${key === todayKey ? 'today' : ''} ${key === selectedDate ? 'selected' : ''} ${!isWorkday ? 'rest-day' : ''} ${hasRecords ? 'has-records' : ''}`}
                  onClick={() => selectDate(date)}
                  aria-label={`${key}，${isWorkday ? '工作日' : '休息日'}${entryCount ? `，${entryCount}笔收支记录` : ''}${adjustments.length ? `，${adjustments.length}条调整记录` : ''}`}
                  aria-current={key === todayKey ? 'date' : undefined}
                  aria-pressed={key === selectedDate}
                >
                  <span className="day-number">{date.getDate()}</span>
                  <span className="day-badges" aria-hidden="true">
                    {types.slice(0, 3).map((type) => <i className={`day-badge ${type}`} key={type}>{typeShortLabels[type]}</i>)}
                  </span>
                </button>
              );
            })}
          </div>
          <footer className="calendar-legend">
            <span><i className="legend-dot today" />今天</span>
            <span><i className="legend-dot rest" />休息日</span>
            <span><i className="legend-dot records" />有收支或排班调整</span>
          </footer>
        </section>

        <aside className="day-panel" aria-label="当日详情">
          <header className="day-panel-header">
            <div>
              <span className="eyebrow">DAY DETAIL</span>
              <h2>{Number(selectedDate.slice(5, 7))}月{Number(selectedDate.slice(8, 10))}日</h2>
              <p>{fromDateKey(selectedDate).toLocaleDateString('zh-CN', { weekday: 'long' })}</p>
            </div>
            <span className={`day-type ${selectedHasDefaultSchedule ? '' : 'rest'}`}>{selectedHasDefaultSchedule ? '默认工作日' : '默认休息日'}</span>
          </header>

          <div className="segmented-control" role="group" aria-label="当日详情导航">
            <button type="button" aria-pressed={activePanel === 'ledger'} aria-controls="calendar-ledger" onClick={() => setActivePanel('ledger')}>收支</button>
            <button type="button" aria-pressed={activePanel === 'schedule'} aria-controls="calendar-schedule" onClick={() => setActivePanel('schedule')}>排班</button>
          </div>

          <section id="calendar-ledger" className="calendar-ledger" aria-labelledby="calendar-ledger-title" hidden={activePanel !== 'ledger'}>
            <div className="exception-list-heading">
              <h3 id="calendar-ledger-title">当日收支</h3>
              <span>{selectedEntries.length} 笔</span>
            </div>
            {selectedEntries.length > 0 ? (
              <>
                <div className="calendar-ledger-totals">
                  <span>收入 {formatMoney(selectedIncome, visible)}</span>
                  <span>支出 {formatMoney(selectedExpense, visible)}</span>
                </div>
                {selectedEntries.map((item) => (
                  <LedgerEntryRow
                    key={`${item.kind}-${item.record.id}`}
                    item={item}
                    visible={visible}
                    onEdit={(entry) => setLedgerEditor({ item: entry })}
                    onDelete={removeEntry}
                  />
                ))}
              </>
            ) : <p className="calendar-ledger-empty">这一天还没有收支记录。</p>}
            <button type="button" className="button secondary full-width calendar-ledger-add" onClick={() => setLedgerEditor({})}>
              <Plus size={17} aria-hidden="true" /> 记一笔
            </button>
          </section>

          <section id="calendar-schedule" aria-labelledby="calendar-schedule-title" hidden={activePanel !== 'schedule'}>
            <div className="default-schedule">
              <Clock3 size={19} aria-hidden="true" />
              <div>
                <strong>{selectedHasDefaultSchedule ? `${settings.workStart} – ${settings.workEnd}` : '默认无排班'}</strong>
                <p>{selectedHasDefaultSchedule
                  ? settings.includeLunch
                    ? `午休 ${settings.lunchStart}–${settings.lunchEnd}，计薪`
                    : `扣除午休 ${settings.lunchStart}–${settings.lunchEnd}`
                  : '可添加补班或加班记录'}</p>
              </div>
            </div>

            <div className="exception-list-heading">
              <h3 id="calendar-schedule-title">当日调整</h3>
              <span>{selectedExceptions.length} 条</span>
            </div>

            <div className="exception-list">
              {selectedExceptions.length === 0 && (
                <div className="empty-day">
                  <BriefcaseBusiness size={26} aria-hidden="true" />
                  <p>当天按默认排班执行</p>
                  <small>有请假、调休或加班时再添加</small>
                </div>
              )}
              {selectedExceptions.map((exception) => (
                <article className={`exception-item ${exception.type}`} key={exception.id}>
                  <span className={`exception-type-badge ${exception.type}`}>{typeShortLabels[exception.type]}</span>
                  <div className="exception-content">
                    <strong>{typeLabels[exception.type]}{exception.type === 'leave' ? ` · ${exception.paid ? '带薪' : '不计薪'}` : ''}</strong>
                    <p>{exception.start} – {exception.end}</p>
                    {exception.type === 'overtime' && <small>{exception.multiplier} 倍工资</small>}
                    {exception.type === 'business_trip' && <small>补贴 {formatMoney(exception.allowance ?? 0, visible)} · {exception.start} 计入</small>}
                    {exception.note && <small>{exception.note}</small>}
                  </div>
                  <div className="exception-actions">
                    <button type="button" className="icon-button small" aria-label={`编辑${typeLabels[exception.type]}记录`} onClick={() => setDraft({ ...exception })}>
                      <Pencil size={15} aria-hidden="true" />
                    </button>
                    <button type="button" className="icon-button small danger" aria-label={`删除${typeLabels[exception.type]}记录`} onClick={() => remove(exception)}>
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </article>
              ))}
            </div>

            {!draft && (
              <button type="button" className="button secondary full-width" onClick={openScheduleEditor}>
                <Plus size={17} aria-hidden="true" /> 添加当日调整
              </button>
            )}

            {draft && (
              <form className="exception-form" onSubmit={submit}>
                <div className="exception-form-title">
                  <h3>{draft.id ? '编辑记录' : '添加记录'}</h3>
                  <button type="button" className="text-button" onClick={() => { setDraft(null); setError(''); }}>取消</button>
                </div>
                <label className="field">
                  <span>记录类型</span>
                  <select value={draft.type} onChange={(event) => changeType(event.target.value as ExceptionType)}>
                    {(Object.keys(typeLabels) as ExceptionType[]).map((type) => <option value={type} key={type}>{typeLabels[type]}</option>)}
                  </select>
                </label>
                <div className="form-grid two-columns">
                  <label className="field">
                    <span>开始时间</span>
                    <input type="time" value={draft.start} onChange={(event) => setDraft({ ...draft, start: event.target.value })} required />
                  </label>
                  <label className="field">
                    <span>结束时间</span>
                    <input type="time" value={draft.end} onChange={(event) => setDraft({ ...draft, end: event.target.value })} required />
                  </label>
                </div>
                {draft.type === 'leave' && (
                  <label className="switch-row compact">
                    <span><strong>带薪请假</strong><small>开启后不扣除计薪时间</small></span>
                    <span className="switch-control">
                      <input type="checkbox" checked={draft.paid} onChange={(event) => setDraft({ ...draft, paid: event.target.checked })} />
                      <span aria-hidden="true" />
                    </span>
                  </label>
                )}
                {draft.type === 'overtime' && (
                  <label className="field">
                    <span>加班倍率</span>
                    <input type="number" min="0.1" step="0.1" value={draft.multiplier} onChange={(event) => setDraft({ ...draft, multiplier: Number(event.target.value) })} onWheel={stopNumberWheel} onKeyDown={stopNumberStepKeys} required />
                  </label>
                )}
                {draft.type === 'business_trip' && (
                  <label className="field">
                    <span>出差补贴（元）</span>
                    <input type={visible ? 'number' : 'password'} inputMode="decimal" min="0" step="1" value={draft.allowance} onChange={(event) => setDraft({ ...draft, allowance: Number(event.target.value) })} onWheel={stopNumberWheel} onKeyDown={stopNumberStepKeys} required />
                    <small>补贴会在开始时间计入收入</small>
                  </label>
                )}
                <label className="field">
                  <span>备注（选填）</span>
                  <input type="text" maxLength={40} value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} placeholder="例如：年假、项目上线" />
                </label>
                {error && <p className="form-error" role="alert">{error}</p>}
                <button type="submit" className="button primary full-width">{draft.id ? '保存修改' : '添加记录'}</button>
              </form>
            )}
          </section>
        </aside>
      </div>
      {ledgerEditor && (
        <LedgerEntryModal
          date={selectedDate}
          item={ledgerEditor.item}
          onSave={saveEntry}
          onClose={() => setLedgerEditor(null)}
        />
      )}
    </main>
  );
}
