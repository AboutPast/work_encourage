import { useMemo, useState, type MouseEvent } from 'react';
import { formatMoney } from '../format';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../types';
import { getItemDetails, type LedgerItem } from './LedgerEntry';
import { Modal } from './Modal';

const categoryColors = [
  '#087f8c', '#df6c20', '#7555b7', '#5e9633', '#c43c60',
  '#326bc6', '#d9a819', '#864b35', '#bd64ae', '#12624b',
  '#bd4032', '#408dae', '#697285',
];

interface CategoryTotal {
  category: LedgerItem['record']['category'];
  label: string;
  amount: number;
  color: string;
}

interface LedgerChartProps {
  items: LedgerItem[];
  dateRange: string;
  visible: boolean;
  onTogglePrivacy: () => void;
  onSelectCategory: (category: CategoryTotal['category']) => void;
  onClose: () => void;
}

export function LedgerChart({ items, dateRange, visible, onTogglePrivacy, onSelectCategory, onClose }: LedgerChartProps) {
  const [kind, setKind] = useState<LedgerItem['kind']>('expense');
  const [hovered, setHovered] = useState<CategoryTotal['category']>();
  const label = kind === 'expense' ? '支出' : '收入';

  const { total, slices } = useMemo(() => {
    const totals = new Map<CategoryTotal['category'], CategoryTotal>();
    for (const item of items) {
      if (item.kind !== kind || item.record.amount <= 0 || !Number.isFinite(item.record.amount)) continue;
      const { label } = getItemDetails(item);
      const category = item.record.category;
      const previous = totals.get(category);
      if (previous) {
        previous.amount += item.record.amount;
      } else {
        const index = item.kind === 'expense'
          ? EXPENSE_CATEGORIES.indexOf(item.record.category)
          : INCOME_CATEGORIES.indexOf(item.record.category);
        totals.set(category, { category, label, amount: item.record.amount, color: categoryColors[index] ?? '#697285' });
      }
    }
    const categories = [...totals.values()].sort((a, b) => b.amount - a.amount);
    const total = categories.reduce((sum, category) => sum + category.amount, 0);
    let cumulative = 0;
    const slices = categories.map((category, index) => {
      const start = cumulative / total;
      cumulative += category.amount;
      const end = index === categories.length - 1 ? 1 : cumulative / total;
      return { ...category, start, end };
    });
    return { total, slices };
  }, [items, kind]);

  const active = slices.find((slice) => slice.category === hovered);
  const gradient = slices.map((slice) => {
    const color = active && active !== slice ? `${slice.color}50` : slice.color;
    return `${color} ${slice.start}turn ${slice.end}turn`;
  }).join(', ');

  function categoryAtPointer(event: MouseEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const radius = bounds.width / 2;
    const x = event.clientX - bounds.left - radius;
    const y = event.clientY - bounds.top - radius;
    if (Math.hypot(x, y) > radius) return;
    const turn = (Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1;
    return slices.find((slice) => turn >= slice.start && turn < slice.end)?.category;
  }

  function switchKind(next: LedgerItem['kind']) {
    setKind(next);
    setHovered(undefined);
  }

  return (
    <Modal title="收支饼状图" description={dateRange} onClose={onClose} wide>
      <div className="segmented-control" role="group" aria-label="收支类型">
        <button type="button" aria-pressed={kind === 'expense'} onClick={() => switchKind('expense')}>支出</button>
        <button type="button" aria-pressed={kind === 'income'} onClick={() => switchKind('income')}>收入</button>
      </div>
      <div className="ledger-chart-summary">
        <p>{label}合计 <strong>{formatMoney(total, visible)}</strong></p>
        <button type="button" className="text-button" onClick={onTogglePrivacy}>{visible ? '隐藏金额' : '显示金额'}</button>
      </div>
      {slices.length > 0 ? (
        <div className="ledger-chart-layout">
          <div className="ledger-chart-plot">
            <div
              className={active && slices.length === 1 ? 'ledger-chart-pie highlighted' : 'ledger-chart-pie'}
              role="img"
              aria-label={`${label}类别占比`}
              style={{ backgroundImage: `conic-gradient(${gradient})` }}
              onPointerMove={(event) => {
                if (event.pointerType !== 'touch') setHovered(categoryAtPointer(event));
              }}
              onPointerLeave={() => setHovered(undefined)}
              onClick={(event) => {
                const category = categoryAtPointer(event);
                if (category) onSelectCategory(category);
              }}
            />
            {active && (
              <div className="ledger-chart-tooltip" role="tooltip">
                <span>{active.label}</span>
                <strong>{formatMoney(active.amount, visible)}</strong>
              </div>
            )}
          </div>
          <ul className="ledger-chart-legend" aria-label={`${label}类别与金额`}>
            {slices.map((slice) => (
              <li key={slice.category}>
                <button
                  type="button"
                  aria-label={`查看${slice.label}${label}明细 · ${formatMoney(slice.amount, visible)}`}
                  className={active === slice ? 'active' : undefined}
                  onPointerEnter={(event) => {
                    if (event.pointerType !== 'touch') setHovered(slice.category);
                  }}
                  onPointerLeave={() => setHovered(undefined)}
                  onClick={() => onSelectCategory(slice.category)}
                >
                  <span className="ledger-chart-swatch" style={{ backgroundColor: slice.color }} aria-hidden="true" />
                  <span>{slice.label}</span>
                  <strong>{formatMoney(slice.amount, visible)}</strong>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="ledger-chart-empty">所选日期没有{label}记录。</p>
      )}
    </Modal>
  );
}
