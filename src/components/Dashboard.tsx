import {
  ArrowRight,
  Calculator,
  CalendarDays,
  Clock3,
  Eye,
  EyeOff,
  Gauge,
  Hourglass,
  Sparkles,
  WalletCards,
} from 'lucide-react';
import { calculatePeriodEarnings, formatDuration, getWorkSummary } from '../salaryEngine';
import { formatClock, formatFullDate, formatMoney, formatRate } from '../format';
import type { AppData } from '../types';

interface DashboardProps {
  data: AppData;
  now: Date;
  visible: boolean;
  onTogglePrivacy: () => void;
  onOpenConverter: () => void;
  onOpenCalendar: () => void;
}

export function Dashboard({ data, now, visible, onTogglePrivacy, onOpenConverter, onOpenCalendar }: DashboardProps) {
  const { settings, exceptions } = data;
  const today = calculatePeriodEarnings('daily', settings, exceptions, now);
  const week = calculatePeriodEarnings('weekly', settings, exceptions, now);
  const month = calculatePeriodEarnings('monthly', settings, exceptions, now);
  const summary = getWorkSummary(settings, exceptions, now);

  return (
    <main className="page dashboard" id="main-content">
      <div className="today-bar">
        <div className="date-display">
          <CalendarDays size={18} aria-hidden="true" />
          <span>{formatFullDate(now)}</span>
        </div>
        <time className="live-clock">{formatClock(now)}</time>
        <span className={`status-badge ${summary.isWorking ? 'working' : ''}`}>
          <span aria-hidden="true" />
          {summary.status}
        </span>
      </div>

      <section className="earning-card" aria-labelledby="today-earned-title">
        <div className="earning-card-top">
          <div className="earning-label">
            <span className="auto-dot" aria-hidden="true" />
            <h2 id="today-earned-title">今日已赚</h2>
            <span className="auto-label">自动计薪</span>
          </div>
          <button
            type="button"
            className="icon-button privacy-inline"
            onClick={onTogglePrivacy}
            aria-label={visible ? '隐藏所有金额' : '显示所有金额'}
            title={visible ? '隐藏金额' : '显示金额'}
          >
            {visible ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
          </button>
        </div>

        <div className={`hero-amount ${!visible ? 'masked' : ''}`} aria-live="off">
          {formatMoney(today.total, visible, 4)}
        </div>
        <p className="earning-caption">每一分一秒，都在变成喜欢的生活。</p>

        <div className="earning-metrics">
          <div className="metric">
            <span className="metric-icon" aria-hidden="true"><Gauge size={18} /></span>
            <div>
              <p><span className="metric-full">当前赚钱速度</span><span className="metric-compact">赚钱速度</span></p>
              <strong>{formatRate(summary.currentRate, visible)} <small>元/秒</small></strong>
            </div>
          </div>
          <div className="metric">
            <span className="metric-icon" aria-hidden="true"><Hourglass size={18} /></span>
            <div>
              <p>距离下班</p>
              <strong>
                {summary.totalSeconds ? (
                  <>
                    <span className="metric-full">{formatDuration(summary.remainingMs)}</span>
                    <span className="metric-compact">{formatDuration(summary.remainingMs, true)}</span>
                  </>
                ) : '今天休息'}
              </strong>
            </div>
          </div>
          <div className="metric progress-metric">
            <span className="metric-icon" aria-hidden="true"><Clock3 size={18} /></span>
            <div>
              <p><span className="metric-full">今日工时进度</span><span className="metric-compact">工时进度</span></p>
              <strong>{(summary.progress * 100).toFixed(1)}%</strong>
            </div>
          </div>
        </div>

        <div className="work-progress">
          <div
            className="progress-track"
            role="progressbar"
            aria-label="今日工时进度"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(summary.progress * 100)}
          >
            <span style={{ transform: `scaleX(${summary.progress})` }} />
          </div>
          <div className="work-progress-labels">
            <span>{settings.workStart}</span>
            <span>{settings.workEnd}</span>
          </div>
        </div>

        <div className="encouragement">
          <Sparkles size={20} aria-hidden="true" />
          <p>
            {summary.isWorking
              ? '别着急，你正在向喜欢的生活一点点靠近。'
              : summary.status === '今日已下班'
                ? '今天的努力已经到账，好好休息吧。'
                : '排班已设置好，到点会自动为你计薪。'}
          </p>
        </div>
      </section>

      <section className="period-stats" aria-label="周期收入统计">
        <article className="period-card">
          <span className="period-icon" aria-hidden="true"><WalletCards size={21} /></span>
          <div>
            <p>本周已赚</p>
            <strong>{formatMoney(week.total, visible)}</strong>
            <small>周一至今 · 自动汇总</small>
          </div>
        </article>
        <article className="period-card">
          <span className="period-icon warm" aria-hidden="true"><CalendarDays size={21} /></span>
          <div>
            <p>本月已赚</p>
            <strong>{formatMoney(month.total, visible)}</strong>
            <small>本月 1 日至今 · 自动汇总</small>
          </div>
        </article>
      </section>
      <div className="dashboard-shortcuts">
        <button type="button" className="calendar-shortcut converter-shortcut" onClick={onOpenConverter}>
          <Calculator size={20} aria-hidden="true" />
          <span>
            <strong className="shortcut-label-compact">工时换算</strong>
            <strong className="shortcut-label-full">喜欢的东西，需要工作多久才能买到？</strong>
            <small>输入价格，按你的工资和排班换算工作时间</small>
          </span>
          <ArrowRight size={19} aria-hidden="true" />
        </button>

        <button type="button" className="calendar-shortcut" onClick={onOpenCalendar}>
          <CalendarDays size={20} aria-hidden="true" />
          <span>
            <strong className="shortcut-label-compact">排班调整</strong>
            <strong className="shortcut-label-full">今天有请假、调休或加班？</strong>
            <small>去日历按时段调整，统计结果会自动更新</small>
          </span>
          <ArrowRight size={19} aria-hidden="true" />
        </button>
      </div>
    </main>
  );
}
