import { useMemo, useState, type FormEvent } from 'react';
import { Calculator, Clock3, Hourglass, Tag } from 'lucide-react';
import { formatMoney } from '../format';
import { stopNumberStepKeys, stopNumberWheel } from '../numberInput';
import { estimatePurchaseTime, formatWorkDuration } from '../purchase';
import { getBaseSecondRate, toDateKey } from '../salaryEngine';
import type { DayException, Settings } from '../types';

interface ConverterViewProps {
  settings: Settings;
  exceptions: DayException[];
  now: Date;
  visible: boolean;
}

function formatAvailableAt(timestamp: number, now: Date): string {
  const date = new Date(timestamp);
  const time = date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  if (toDateKey(date) === toDateKey(now)) return `今天 ${time}`;
  return `${date.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  })} ${time}`;
}

export function ConverterView({ settings, exceptions, now, visible }: ConverterViewProps) {
  const [itemName, setItemName] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const price = Number(priceInput);
  const valid = priceInput.trim() !== '' && Number.isFinite(price) && price > 0;
  const showError = priceInput.trim() !== '' && !valid;

  const estimate = useMemo(
    () => valid ? estimatePurchaseTime(price, settings, exceptions, now) : null,
    [price, settings, exceptions, now, valid],
  );
  const hourlyRate = getBaseSecondRate(settings, now) * 3600;

  function submit(event: FormEvent) {
    event.preventDefault();
  }

  return (
    <main className="page converter-page" id="main-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">WORK FOR IT</span>
          <h1>喜欢的东西，需要工作多久？</h1>
          <p>把价格换算成工作时间，再看看它是否值得你为之努力。</p>
        </div>
      </div>

      <div className="converter-layout">
        <section className="converter-input-card" aria-labelledby="converter-input-title">
          <div className="converter-card-heading">
            <span className="converter-icon" aria-hidden="true"><Tag size={21} /></span>
            <div>
              <h2 id="converter-input-title">物品价格</h2>
              <p>输入后自动换算，无需保存</p>
            </div>
          </div>

          <form className="converter-form" onSubmit={submit}>
            <label className="field">
              <span>物品名称（选填）</span>
              <input
                type="text"
                maxLength={30}
                value={itemName}
                onChange={(event) => setItemName(event.target.value)}
                placeholder="例如：降噪耳机"
              />
            </label>
            <label className="field price-field">
              <span>物品价格（元）</span>
              <span className="price-input-wrap">
                <span aria-hidden="true">¥</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  value={priceInput}
                  onChange={(event) => setPriceInput(event.target.value)}
                  onWheel={stopNumberWheel}
                  onKeyDown={stopNumberStepKeys}
                  placeholder="0.00"
                  autoFocus
                  aria-describedby="price-help"
                />
              </span>
            </label>
            {showError && <p className="form-error" role="alert">请输入大于 0 的有效价格。</p>}
            <p className="field-help" id="price-help">这里只做工作时长换算，不会自动添加支出记录。</p>
          </form>

          <div className="converter-assumptions">
            <Calculator size={18} aria-hidden="true" />
            <p>根据当前月薪、排班、午休和加班倍率估算，不计算已有存款与额外收入。</p>
          </div>
        </section>

        <section className="purchase-result" aria-label="工作时间换算结果">
          <div className="purchase-result-label">
            <Clock3 size={19} aria-hidden="true" />
            <span>累计工作时长</span>
          </div>

          {!valid && (
            <div className="purchase-placeholder">
              <Hourglass size={32} aria-hidden="true" />
              <h2>输入价格，看看要工作多久</h2>
              <p>从一杯咖啡到一台电脑，都可以换算成具体的劳动时间。</p>
            </div>
          )}

          {valid && estimate && (
            <div className="purchase-result-content">
              <h2>{itemName.trim() ? `「${itemName.trim()}」需要` : '这件物品需要'}</h2>
              <strong className="work-duration">{formatWorkDuration(estimate.workMs)}</strong>
              <p className="purchase-result-caption">从现在开始，按你的排班累计计薪。</p>
              <dl className="purchase-result-metrics">
                <div>
                  <dt>预计可以买到</dt>
                  <dd>{formatAvailableAt(estimate.availableAt, now)}</dd>
                </div>
                <div>
                  <dt>物品价格</dt>
                  <dd>{formatMoney(price, visible)}</dd>
                </div>
                <div>
                  <dt>本月参考时薪</dt>
                  <dd>{formatMoney(hourlyRate, visible)} / 小时</dd>
                </div>
              </dl>
            </div>
          )}

          {valid && !estimate && (
            <div className="purchase-placeholder">
              <Hourglass size={32} aria-hidden="true" />
              <h2>按当前设置暂时无法换算</h2>
              <p>请确认月薪大于 0 且未来有计薪排班。按当前收入需要 10 年以上的价格也不会显示预计时间。</p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
