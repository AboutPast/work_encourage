export function formatMoney(amount: number, visible: boolean, decimals = 2): string {
  if (!visible) return '¥ ****';
  return `¥ ${amount.toLocaleString('zh-CN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatRate(rate: number, visible: boolean): string {
  if (!visible) return '****';
  return rate.toLocaleString('zh-CN', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
}

export function formatClock(date: Date): string {
  return date.toLocaleTimeString('zh-CN', { hour12: false });
}

export function formatFullDate(date: Date): string {
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${weekdays[date.getDay()]}`;
}

export function formatMonth(date: Date): string {
  return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月`;
}
