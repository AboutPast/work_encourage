import type { KeyboardEvent, SyntheticEvent } from 'react';

/**
 * 数字输入框（type="number"）会在鼠标滚轮扫过时按 step 静默加减数值。
 * 例如金额输入 38.7 后向下滚一格会变成 38.69，用户完全没有察觉。
 * 这里在滚轮触发时让输入框失焦，浏览器就不会再执行步进。
 */
export function stopNumberWheel(event: SyntheticEvent<HTMLInputElement>) {
  event.currentTarget.blur();
}

/** 上下方向键同样会让数字输入框按 step 改变数值，一并拦截。 */
export function stopNumberStepKeys(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault();
  }
}
