import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503 }));
});

async function openAtWorkday(page: import('@playwright/test').Page) {
  await page.clock.install({ time: new Date(2026, 10, 4, 16, 18, 34) });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '今日已赚' })).toBeVisible();
}

test('dashboard protects amounts and reveals them on demand', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openAtWorkday(page);

  await expect(page.locator('.hero-amount')).toHaveText('¥ ****');
  await expect(page.getByText('下午上班中')).toBeVisible();
  await page.getByRole('button', { name: '显示所有金额' }).first().click();
  await expect(page.locator('.hero-amount')).not.toHaveText('¥ ****');
  await expect(page.locator('.hero-amount')).toContainText('¥');
  await page.screenshot({ path: 'artifacts/dashboard-desktop.png', fullPage: true });
  expect(errors).toEqual([]);
});

test('settings save salary and schedule changes', async ({ page }) => {
  await openAtWorkday(page);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByLabel('固定月薪（元）').fill('16000');
  await page.getByLabel('午休时间计入薪资').uncheck();
  await page.getByRole('radio', { name: '单休 周一至周六' }).check();
  await page.getByRole('button', { name: '保存并重新计算' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(page.getByLabel('固定月薪（元）')).toHaveValue('16000');
  await expect(page.getByLabel('午休时间计入薪资')).not.toBeChecked();
  await expect(page.getByRole('radio', { name: '单休 周一至周六' })).toBeChecked();
});

test('calendar adds, edits and deletes a timed overtime record', async ({ page }) => {
  await openAtWorkday(page);
  await page.locator('.desktop-nav').getByRole('button', { name: '日历' }).click();
  await expect(page.getByRole('button', { name: '添加记录', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '排班', exact: true }).click();
  await page.getByRole('button', { name: '添加当日调整', exact: true }).click();
  await page.getByLabel('记录类型').selectOption('overtime');
  await page.getByLabel('开始时间').fill('19:00');
  await page.getByLabel('结束时间').fill('21:00');
  await page.getByLabel('加班倍率').fill('2');
  await page.locator('.exception-form').getByRole('button', { name: '添加记录', exact: true }).click();

  await expect(page.locator('.exception-item')).toContainText('加班');
  await expect(page.locator('.exception-item')).toContainText('19:00 – 21:00');
  await expect(page.locator('.exception-item')).toContainText('2 倍工资');
  await page.getByRole('button', { name: '编辑加班记录' }).click();
  await page.getByLabel('结束时间').fill('21:30');
  await page.getByRole('button', { name: '保存修改' }).click();
  await expect(page.locator('.exception-item')).toContainText('19:00 – 21:30');
  await page.screenshot({ path: 'artifacts/calendar-desktop.png', fullPage: true });

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: '删除加班记录' }).click();
  await expect(page.locator('.exception-item')).toHaveCount(0);
});

test('calendar switches daily detail panels and manages ledger records', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('work-encourager-v1', JSON.stringify({
      expenses: [{ id: 'expense', date: '2026-11-03', amount: 22.45, category: 'food', note: '午餐' }],
      incomes: [{ id: 'income', date: '2026-11-04', amount: 50, category: 'bonus' }],
      exceptions: [
        { id: 'leave', date: '2026-11-05', type: 'leave', start: '09:00', end: '18:00', paid: true },
        { id: 'rest', date: '2026-11-06', type: 'rest', start: '09:00', end: '18:00' },
      ],
    }));
  });
  await openAtWorkday(page);
  await page.locator('.desktop-nav').getByRole('button', { name: '日历' }).click();
  const day = (date: string) => page.getByRole('button', { name: new RegExp('^2026-11-' + date + '，') });
  const detail = page.getByRole('region', { name: '当日收支' });
  const schedule = page.getByRole('region', { name: '当日调整' });
  const ledgerButton = page.getByRole('button', { name: '收支', exact: true });
  const scheduleButton = page.getByRole('button', { name: '排班', exact: true });

  await expect(day('04')).toHaveCSS('background-color', 'rgb(229, 244, 236)');
  await expect(day('05')).toHaveClass(/has-records/);
  await expect(day('06')).toHaveCSS('background-color', 'rgb(240, 242, 243)');
  await expect(day('08')).toHaveCSS('background-color', 'rgb(240, 242, 243)');
  await expect(day('08')).not.toHaveClass(/has-records/);
  expect(await day('03').evaluate((cell) => getComputedStyle(cell, '::after').backgroundColor)).toBe('rgb(37, 99, 235)');

  await expect(ledgerButton).toHaveAttribute('aria-pressed', 'true');
  await expect(schedule).toBeHidden();
  await expect(detail).toContainText('奖金');
  await expect(detail).toContainText('¥ ****');
  await page.getByRole('button', { name: '显示所有金额' }).click();
  await detail.getByRole('button', { name: '编辑奖金收入' }).click();
  let editor = page.getByRole('dialog', { name: '编辑收入' });
  await editor.getByLabel('收入金额（元）').fill('55.25');
  await editor.getByRole('button', { name: '保存修改' }).click();
  await expect(detail).toContainText('收入 ¥ 55.25');

  await day('03').click();
  await expect(detail).toContainText('午餐');
  await expect(detail).toContainText('支出 ¥ 22.45');
  await detail.getByRole('button', { name: '编辑饮食支出' }).click();
  editor = page.getByRole('dialog', { name: '编辑支出' });
  await editor.getByLabel('消费日期').fill('2026-11-05');
  await editor.getByLabel('消费金额（元）').fill('28.75');
  await editor.getByRole('button', { name: '保存修改' }).click();
  await expect(day('03')).not.toHaveClass(/has-records/);
  await expect(day('05')).toHaveAttribute('aria-pressed', 'true');
  await expect(day('05')).toHaveAccessibleName(/1笔收支记录，1条调整记录/);
  await expect(detail).toContainText('支出 ¥ 28.75');
  await scheduleButton.click();
  await expect(scheduleButton).toHaveAttribute('aria-pressed', 'true');
  await expect(detail).toBeHidden();
  await expect(schedule.locator('.exception-item')).toContainText('带薪');
  await ledgerButton.click();
  await expect(schedule).toBeHidden();

  await day('03').click();
  await expect(detail).toContainText('这一天还没有收支记录');
  await detail.getByRole('button', { name: '记一笔' }).click();
  editor = page.getByRole('dialog', { name: '记一笔支出' });
  await expect(editor.getByLabel('消费日期')).toHaveValue('2026-11-03');
  await editor.getByRole('radio', { name: '收入', exact: true }).check();
  editor = page.getByRole('dialog', { name: '记一笔收入' });
  await editor.getByLabel('收入金额（元）').fill('16.5');
  await editor.getByRole('button', { name: '保存收入' }).click();
  await expect(detail).toContainText('收入 ¥ 16.50');
  await expect(day('03')).toHaveAccessibleName(/1笔收支记录/);

  const deleteIncome = detail.getByRole('button', { name: '删除奖金收入' });
  page.once('dialog', (dialog) => dialog.dismiss());
  await deleteIncome.click();
  await expect(detail).toContainText('收入 ¥ 16.50');
  page.once('dialog', (dialog) => dialog.accept());
  await deleteIncome.click();
  await expect(detail).toContainText('这一天还没有收支记录');
  await expect(day('03')).not.toHaveClass(/has-records/);

  await day('05').click();
  await page.setViewportSize({ width: 375, height: 812 });
  const deleteExpense = detail.getByRole('button', { name: '删除饮食支出' });
  await deleteExpense.scrollIntoViewIfNeeded();
  await expect(deleteExpense).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.locator('.mobile-nav').getByRole('button', { name: '记账' }).click();
  await page.getByLabel('查看日期').fill('2026-11-05');
  await expect(page.locator('.expense-item')).toContainText('28.75');
});

test('converter turns an item price into work duration', async ({ page }) => {
  await openAtWorkday(page);
  await page.locator('.desktop-nav').getByRole('button', { name: '换算' }).click();
  await expect(page.getByRole('heading', { name: '喜欢的东西，需要工作多久？' })).toBeVisible();
  await page.getByLabel('物品名称（选填）').fill('降噪耳机');
  await page.getByLabel('物品价格（元）').fill('800');
  await expect(page.locator('.purchase-result-content h2')).toHaveText('「降噪耳机」需要');
  await expect(page.locator('.work-duration')).toContainText('小时');
  await expect(page.locator('.purchase-result-metrics')).toContainText('预计可以买到');
  await page.screenshot({ path: 'artifacts/converter-desktop.png', fullPage: true });
});

test('ledger records expenses and extra income and updates balances', async ({ page }) => {
  await openAtWorkday(page);
  await page.locator('.desktop-nav').getByRole('button', { name: '记账' }).click();
  await expect(page.getByRole('heading', { name: '认真赚钱，记录每笔收支' })).toBeVisible();
  await expect(page.locator('.balance-card')).toHaveCount(3);

  await page.getByRole('button', { name: '记一笔', exact: true }).click();
  await page.getByLabel('消费日期').fill('2026-11-04');
  await page.getByLabel('消费金额（元）').fill('35.50');
  await page.getByRole('radio', { name: '饮食', exact: true }).check();
  await page.getByLabel('备注（选填）').fill('晚餐');
  await page.getByRole('button', { name: '保存支出' }).click();

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.expense-item')).toContainText('饮食');
  await expect(page.locator('.expense-item')).toContainText('晚餐');
  await page.getByRole('button', { name: '显示所有金额' }).click();
  await expect(page.locator('.expense-amount')).toContainText('35.50');
  await expect(page.locator('.balance-card').first()).toContainText('35.50');

  await page.getByRole('button', { name: '编辑饮食支出' }).click();
  await page.getByLabel('消费金额（元）').fill('40');
  await page.getByRole('button', { name: '保存修改' }).click();
  await expect(page.locator('.expense-item.expense .expense-amount')).toContainText('40.00');

  await page.getByRole('button', { name: '记一笔', exact: true }).click();
  await page.getByRole('radio', { name: '收入', exact: true }).check();
  await page.getByLabel('收入日期').fill('2026-11-04');
  await page.getByLabel('收入金额（元）').fill('200');
  await page.getByRole('radio', { name: '奖金', exact: true }).check();
  await page.getByLabel('备注（选填）').fill('项目奖金');
  await page.getByRole('button', { name: '保存收入' }).click();
  await expect(page.locator('.expense-item.income')).toContainText('项目奖金');
  await expect(page.locator('.expense-item.income .expense-amount')).toContainText('+¥ 200.00');
  await expect(page.locator('.balance-card').first()).toContainText('200.00');

  await page.getByRole('button', { name: '编辑奖金收入' }).click();
  await page.getByLabel('收入金额（元）').fill('250');
  await expect(page.getByRole('radio', { name: '收入', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '保存修改' }).click();
  await expect(page.locator('.expense-item.income .expense-amount')).toContainText('+¥ 250.00');
  await page.screenshot({ path: 'artifacts/ledger-desktop.png', fullPage: true });

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: '删除饮食支出' }).click();
  await expect(page.locator('.expense-item')).toHaveCount(1);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: '删除奖金收入' }).click();
  await expect(page.locator('.expense-item')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '还没有收支记录' })).toBeVisible();
});

test('ledger only shows records for the selected date', async ({ page }) => {
  await openAtWorkday(page);
  await page.locator('.desktop-nav').getByRole('button', { name: '记账' }).click();
  const datePicker = page.getByLabel('查看日期', { exact: true });
  await expect(datePicker).toHaveValue('2026-11-04');

  await page.getByRole('button', { name: '记一笔', exact: true }).click();
  await page.getByLabel('消费金额（元）').fill('35');
  await page.getByLabel('备注（选填）').fill('今天晚餐');
  await page.getByRole('button', { name: '保存支出' }).click();
  await expect(page.locator('.expense-items')).toContainText('今天晚餐');

  await page.getByRole('button', { name: '记一笔', exact: true }).click();
  await page.getByLabel('消费日期').fill('2026-11-03');
  await page.getByLabel('消费金额（元）').fill('18');
  await page.getByLabel('备注（选填）').fill('昨天午餐');
  await page.getByRole('button', { name: '保存支出' }).click();

  await expect(datePicker).toHaveValue('2026-11-03');
  await expect(page.locator('.expense-item')).toHaveCount(1);
  await expect(page.locator('.expense-items')).toContainText('昨天午餐');
  await expect(page.locator('.expense-items')).not.toContainText('今天晚餐');

  await page.getByRole('button', { name: '回到今天' }).click();
  await expect(datePicker).toHaveValue('2026-11-04');
  await expect(page.locator('.expense-item')).toHaveCount(1);
  await expect(page.locator('.expense-items')).toContainText('今天晚餐');
  await expect(page.locator('.expense-items')).not.toContainText('昨天午餐');

  await datePicker.fill('2026-11-03');
  await expect(page.locator('.expense-items')).toContainText('昨天午餐');
  await expect(page.locator('.expense-items')).not.toContainText('今天晚餐');
});

test('ledger filters date ranges and totals the records across days', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('work-encourager-v1', JSON.stringify({
      expenses: [
        { id: 'a', date: '2026-11-01', amount: 10 },
        { id: 'b', date: '2026-11-02', amount: 20, createdAt: '2026-11-09T10:00:00.000Z' },
        { id: 'c', date: '2026-11-08', amount: 30 },
        { id: 'd', date: '2026-11-30', amount: 40 },
        { id: 'e', date: '2026-12-01', amount: 500 },
      ],
      incomes: [{ id: 'f', date: '2026-11-04', amount: 60 }],
    }));
  });
  await openAtWorkday(page);
  await page.locator('.desktop-nav').getByRole('button', { name: '记账' }).click();
  const ledger = page.getByRole('region', { name: '收支明细' });
  const totals = ledger.getByRole('status');
  const start = ledger.getByLabel('开始日期');
  const end = ledger.getByLabel('结束日期');
  const dayGroups = ledger.getByRole('region', { name: /收支记录/ });

  await ledger.getByRole('button', { name: '本周', exact: true }).click();
  await expect(start).toHaveValue('2026-11-02');
  await expect(end).toHaveValue('2026-11-08');
  await expect(dayGroups).toHaveCount(3);
  await expect(dayGroups.first()).toHaveAccessibleName('2026-11-08收支记录');
  await expect(dayGroups.last()).toHaveAccessibleName('2026-11-02收支记录');
  await expect(totals).toContainText('3 笔记录');
  await expect(totals).toContainText('¥ ****');
  await page.getByRole('button', { name: '显示所有金额' }).click();
  await expect(totals.locator('dd')).toHaveText(['¥ 60.00', '¥ 50.00', '+¥ 10.00']);

  await ledger.getByRole('button', { name: '本月', exact: true }).click();
  await expect(start).toHaveValue('2026-11-01');
  await expect(end).toHaveValue('2026-11-30');
  await expect(totals).toContainText('5 笔记录');
  await expect(totals.locator('dd')).toHaveText(['¥ 60.00', '¥ 100.00', '−¥ 40.00']);

  await ledger.getByRole('button', { name: '回到今天' }).click();
  await expect(ledger.getByLabel('查看日期')).toHaveValue('2026-11-04');
  await ledger.getByRole('button', { name: '选择日期范围' }).click();
  await end.fill('2026-11-02');
  await expect(ledger.getByRole('alert')).toHaveText('结束日期不能早于开始日期。');
  await start.fill('2026-11-01');
  await expect(totals).toContainText('2 笔记录');
  await expect(totals.locator('dd')).toHaveText(['¥ 0.00', '¥ 30.00', '−¥ 30.00']);
  await expect(dayGroups).toHaveCount(2);

  await page.setViewportSize({ width: 375, height: 812 });
  await end.scrollIntoViewIfNeeded();
  await expect(end).toBeInViewport({ ratio: 1 });
  expect(await ledger.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
});

test('ledger filters by date and note, and drills down from pie slices and legends', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('work-encourager-v1', JSON.stringify({
      expenses: [
        { id: 'a', date: '2026-11-02', amount: 45, category: 'food', note: '工作午餐' },
        { id: 'b', date: '2026-11-04', amount: 30, category: 'food', note: '晚餐' },
        { id: 'c', date: '2026-11-08', amount: 25, category: 'transport', note: 'Taxi 打车' },
        { id: 'd', date: '2026-11-09', amount: 200, category: 'digital' },
        { id: 'f', date: '2026-10-31', amount: 42, category: 'transport', note: '月底打车' },
      ],
      incomes: [{ id: 'e', date: '2026-11-02', amount: 180, category: 'bonus' }],
    }));
  });
  await openAtWorkday(page);
  await page.locator('.desktop-nav').getByRole('button', { name: '记账' }).click();
  await page.getByRole('button', { name: '本周', exact: true }).click();
  await page.getByRole('button', { name: '饼状图' }).click();
  const modal = page.getByRole('dialog', { name: '收支饼状图' });
  const chart = modal.getByRole('img', { name: '支出类别占比' });
  const tooltip = modal.getByRole('tooltip');
  await expect(modal).toContainText('2026-11-02 至 2026-11-08');
  await expect(modal).toContainText('¥ ****');
  await modal.getByRole('button', { name: '显示金额' }).click();
  await expect(modal).toContainText('支出合计 ¥ 100.00');
  await expect(modal.getByRole('button', { name: /饮食.*75.00/ })).toBeVisible();
  await expect(modal.getByRole('button', { name: /数码/ })).toHaveCount(0);

  const gradient = await chart.evaluate((element) => getComputedStyle(element).backgroundImage);
  expect(gradient).toContain('conic-gradient');
  const box = (await chart.boundingBox())!;
  const foodPosition = { x: Math.round(box.width * 0.8), y: Math.round(box.height * 0.5) };
  const food = modal.getByRole('button', { name: /饮食.*75.00/ });
  await chart.hover({ position: foodPosition });
  await expect(food).toHaveClass('active');
  await expect(tooltip).toContainText('饮食');
  await expect(tooltip).toContainText('¥ 75.00');
  await chart.click({ position: foodPosition });
  await expect(modal).toBeHidden();
  const category = page.getByLabel('分类筛选');
  const search = page.getByRole('searchbox', { name: '搜索备注' });
  const totals = page.locator('.ledger-totals');
  await expect(category).toHaveValue('food');
  await expect(totals).toContainText('支出合计¥ 75.00');
  await expect(page.locator('.expense-item')).toHaveCount(2);

  await page.getByRole('button', { name: '饼状图' }).click();
  await modal.getByRole('button', { name: '收入', exact: true }).click();
  await expect(modal).toContainText('收入合计 ¥ 180.00');
  await expect(tooltip).toBeHidden();
  await modal.getByRole('button', { name: /查看奖金收入明细.*180.00/ }).click();
  await expect(category).toHaveValue('bonus');
  await expect(totals).toContainText('收入合计¥ 180.00');

  await category.selectOption('transport');
  await search.fill('  TAXI ');
  await expect(totals).toContainText('支出合计¥ 25.00');
  await expect(page.locator('.expense-item')).toContainText('Taxi 打车');
  await search.fill('不存在');
  await expect(page.getByRole('heading', { name: '没有符合筛选条件的记录' })).toBeVisible();
  await page.getByRole('button', { name: '清除筛选' }).click();

  await page.getByRole('button', { name: '上月', exact: true }).click();
  await search.fill('打车');
  await page.getByRole('button', { name: '饼状图' }).click();
  await expect(modal).toContainText('2026-10-01 至 2026-10-31');
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await modal.locator('.modal-panel').evaluate((element) => element.scrollWidth === element.clientWidth)).toBe(true);
  await modal.getByRole('button', { name: /查看交通支出明细.*42.00/ }).click();
  await expect(category).toHaveValue('transport');
  await expect(search).toHaveValue('打车');
  await expect(totals).toContainText('支出合计¥ 42.00');
  await expect(page.locator('.expense-item')).toContainText('月底打车');

  await page.getByRole('button', { name: '清除筛选' }).click();
  await page.getByRole('button', { name: '回到今天' }).click();
  await page.getByRole('button', { name: '饼状图' }).click();
  await expect(modal).toContainText('支出合计 ¥ 30.00');
  await modal.getByRole('button', { name: '收入', exact: true }).click();
  await expect(modal).toContainText('所选日期没有收入记录');
});

test('exports and imports a complete JSON backup with overwrite confirmation', async ({ page }) => {
  await openAtWorkday(page);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByLabel('固定月薪（元）').fill('18000');
  await page.getByRole('button', { name: '保存并重新计算' }).click();

  await page.locator('.desktop-nav').getByRole('button', { name: '记账' }).click();
  await page.getByRole('button', { name: '记一笔', exact: true }).click();
  await page.getByLabel('消费金额（元）').fill('66');
  await page.getByRole('radio', { name: '饮食', exact: true }).check();
  await page.getByLabel('备注（选填）').fill('备份测试晚餐');
  await page.getByRole('button', { name: '保存支出' }).click();

  await page.getByRole('button', { name: '设置', exact: true }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出 JSON' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^上班鼓励器备份-\d{4}-\d{2}-\d{2}\.json$/);
  const backupPath = await download.path();
  expect(backupPath).not.toBeNull();
  const backup = JSON.parse(await readFile(backupPath!, 'utf8'));
  expect(backup.format).toBe('work-encourager-backup');
  expect(backup.version).toBe(1);
  expect(backup.data.settings.monthlySalary).toBe(18000);
  expect(backup.data.expenses).toHaveLength(1);
  await expect(page.locator('.transfer-message')).toContainText('已导出');
  await page.getByRole('button', { name: '取消', exact: true }).click();

  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByLabel('固定月薪（元）').fill('12000');
  await page.getByRole('button', { name: '保存并重新计算' }).click();
  page.once('dialog', (dialog) => {
    expect(dialog.message()).toContain('覆盖当前设备');
    void dialog.accept();
  });
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '导入 JSON', exact: true }).click();
  const fileChooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '选择 JSON 文件', exact: true }).click();
  await (await fileChooser).setFiles(backupPath!);
  await expect(page.locator('.app-toast')).toContainText('备份导入成功');

  await page.locator('.desktop-nav').getByRole('button', { name: '记账' }).click();
  await expect(page.locator('.expense-item')).toContainText('备份测试晚餐');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(page.getByLabel('固定月薪（元）')).toHaveValue('18000');

  await page.getByRole('button', { name: '导入 JSON', exact: true }).click();
  const pasteField = page.getByRole('textbox', { name: '粘贴 JSON 数据' });
  const importPaste = page.getByRole('button', { name: '导入粘贴内容' });
  await expect(importPaste).toBeDisabled();
  await pasteField.fill('{');
  await importPaste.click();
  await expect(page.locator('.transfer-message')).toContainText('备份内容不是有效的 JSON');

  backup.data.expenses[0].note = '粘贴恢复的晚餐';
  const json = JSON.stringify(backup, null, 2);
  await pasteField.fill(json);
  page.once('dialog', (dialog) => dialog.dismiss());
  await importPaste.click();
  await expect(pasteField).toHaveValue(json);
  await expect(page.locator('.expense-item')).toContainText('备份测试晚餐');

  page.once('dialog', (dialog) => {
    expect(dialog.message()).toContain('1 条支出');
    void dialog.accept();
  });
  await importPaste.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.expense-item')).toContainText('粘贴恢复的晚餐');
});

test('logging out requires confirmation', async ({ page }) => {
  await openAtWorkday(page);
  await page.evaluate(() => {
    localStorage.setItem('work-encourager-auth-v1', JSON.stringify({
      token: 'test-token', username: '测试用户', account: 'test',
    }));
  });
  await page.reload();
  const account = page.getByRole('button', { name: '测试用户', exact: true });
  const confirmLogout = page.getByRole('dialog', { name: '退出登录' });

  await account.click();
  await expect(confirmLogout).toBeVisible();
  await confirmLogout.getByRole('button', { name: '取消', exact: true }).click();
  await expect(account).toBeVisible();

  await account.click();
  await page.keyboard.press('Escape');
  await expect(confirmLogout).toBeHidden();
  await expect(account).toBeVisible();

  await account.click();
  await confirmLogout.getByRole('button', { name: '确认退出' }).click();
  await expect(confirmLogout).toBeHidden();
  await expect(page.locator('.app-toast')).toHaveText('已退出登录。');
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible();
});

test('manual sync writes merged records locally and persists sync status', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { value: false }));
  await openAtWorkday(page);
  await page.evaluate(() => {
    localStorage.setItem('work-encourager-auth-v1', JSON.stringify({
      token: 'test-token', username: '测试用户', account: 'test',
    }));
    localStorage.setItem('work-encourager-v1', JSON.stringify({
      expenses: [{ id: 'local', date: '2026-11-04', amount: 25, category: 'transport', note: '本机打车' }],
    }));
  });
  let postRequests = 0;
  await page.route('**/api/data', async (route) => {
    expect(route.request().method()).toBe('POST');
    postRequests++;
    const { data } = route.request().postDataJSON();
    expect(data.expenses[0].id).toBe('local');
    expect(data.cloudSync).toBeUndefined();
    await route.fulfill({
      json: {
        ok: true,
        data: {
          ...data,
          settings: { ...data.settings, monthlySalary: 20000 },
          expenses: [...data.expenses, { id: 'remote', date: '2026-11-04', amount: 42, category: 'food', note: '另一台设备的午餐' }],
        },
      },
    });
  });
  await page.reload();
  const openSettings = page.getByRole('button', { name: '设置', exact: true });
  const settings = page.getByRole('dialog', { name: '排班与薪资设置' });
  const status = settings.locator('.sync-status');
  await openSettings.click();
  await expect(status).toContainText('待同步');
  await expect(status).toContainText('暂无');
  await settings.getByRole('button', { name: '立即同步' }).click();
  await page.getByRole('dialog', { name: '同步成功' }).getByRole('button', { name: '确定' }).click();
  await expect(settings.getByLabel('固定月薪（元）')).toHaveValue('20000');
  await expect(status).toContainText('本机已同步');
  const time = await status.locator('time').getAttribute('datetime');
  expect(time).toBeTruthy();
  expect(postRequests).toBe(1);
  await settings.getByRole('button', { name: '关闭弹窗' }).click();
  await page.locator('.desktop-nav').getByRole('button', { name: '记账' }).click();
  await expect(page.getByText('本机打车')).toBeVisible();
  await expect(page.getByText('另一台设备的午餐')).toBeVisible();

  await page.reload();
  await openSettings.click();
  await expect(status).toContainText('本机已同步');
  await expect(status.locator('time')).toHaveAttribute('datetime', time!);
  await settings.getByLabel('固定月薪（元）').fill('21000');
  await settings.getByRole('button', { name: '保存并重新计算' }).click();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await openSettings.click();
  await expect(status).toContainText('待同步');
  await expect(status.locator('time')).toHaveAttribute('datetime', time!);
});

test('manual sync preserves edits made while the response is in flight', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', { value: false });
    localStorage.setItem('work-encourager-auth-v1', JSON.stringify({
      token: 'test-token', username: '测试用户', account: 'test',
    }));
  });
  let finishFirstRequest!: () => void;
  const firstResponse = new Promise<void>((resolve) => { finishFirstRequest = resolve; });
  let requests = 0;
  await page.route('**/api/data', async (route) => {
    const { data } = route.request().postDataJSON();
    if (++requests === 1) await firstResponse;
    else expect(data.settings.monthlySalary).toBe(21500);
    await route.fulfill({ json: { ok: true, data } });
  });
  await openAtWorkday(page);
  await page.getByRole('button', { name: '立即同步', exact: true }).click();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const settings = page.getByRole('dialog', { name: '排班与薪资设置' });
  await settings.getByLabel('固定月薪（元）').fill('21500');
  await settings.getByRole('button', { name: '保存并重新计算' }).click();
  finishFirstRequest();

  const pending = page.getByRole('dialog', { name: '同步待完成' });
  await expect(pending).toContainText('本机数据在操作期间有更新');
  await pending.getByRole('button', { name: '立即同步' }).click();
  await expect(page.getByRole('dialog', { name: '同步成功' })).toBeVisible();
});

test('cloud failures explain retry, missing backup and expired login', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', { value: false });
    localStorage.setItem('work-encourager-auth-v1', JSON.stringify({
      token: 'test-token', username: '测试用户', account: 'test',
    }));
  });
  let expired = false;
  let restoreRequests = 0;
  await page.route('**/api/data', async (route) => {
    if (route.request().method() === 'POST') {
      if (expired) await route.fulfill({ status: 401, json: { code: 'TOKEN_INVALID' } });
      else await route.abort('internetdisconnected');
    } else {
      restoreRequests++;
      await route.fulfill({ json: { data: null } });
    }
  });

  await openAtWorkday(page);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const settings = page.getByRole('dialog', { name: '排班与薪资设置' });
  const sync = settings.getByRole('button', { name: '立即同步' });
  const restore = settings.getByRole('button', { name: '从云端恢复' });

  await sync.click();
  const syncFailure = page.getByRole('dialog', { name: '同步失败' });
  await expect(syncFailure).toContainText('恢复连接后会自动重试');
  await expect(syncFailure.getByRole('button', { name: '重试' })).toBeVisible();
  await syncFailure.getByRole('button', { name: '确定' }).click();

  page.once('dialog', (dialog) => dialog.dismiss());
  await restore.click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  expect(restoreRequests).toBe(0);

  page.once('dialog', (dialog) => dialog.accept());
  await restore.click();
  const restoreFailure = page.getByRole('dialog', { name: '恢复失败' });
  await expect(restoreFailure).toContainText('这个账号还没有云端备份');
  expired = true;
  await restoreFailure.getByRole('button', { name: '立即同步' }).click();
  await expect(syncFailure).toContainText('登录已失效');
  await syncFailure.getByRole('button', { name: '重新登录' }).click();
  await expect(page.getByRole('dialog', { name: '登录到云端' })).toBeVisible();
});

test('offline edits persist across reload and an in-flight upload leaves newer edits pending', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    localStorage.setItem('work-encourager-auth-v1', JSON.stringify({
      token: 'offline-token', username: '测试用户', account: 'offline',
    }));
  });
  let finishUpload!: () => void;
  const firstResponse = new Promise<void>((resolve) => { finishUpload = resolve; });
  const uploads: number[] = [];
  await page.route('**/api/data', async (route) => {
    const { data } = route.request().postDataJSON();
    uploads.push(data.settings.monthlySalary);
    if (uploads.length === 1) await firstResponse;
    await route.fulfill({ json: { ok: true, data, version: String(uploads.length) } });
  });
  async function editSalary(value: string) {
    await page.getByRole('button', { name: '设置', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '排班与薪资设置' });
    await dialog.getByLabel('固定月薪（元）').fill(value);
    await dialog.getByRole('button', { name: '保存并重新计算' }).click();
  }
  await openAtWorkday(page);
  await editSalary('22000');
  await page.reload();
  expect(uploads).toEqual([]);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { value: true });
    window.dispatchEvent(new Event('online'));
  });
  await expect.poll(() => uploads).toEqual([22000]);
  await editSalary('23000');
  finishUpload();
  await expect.poll(() => uploads).toEqual([22000, 23000]);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(page.locator('.sync-status')).toContainText('本机已同步');
  await expect(page.getByLabel('固定月薪（元）')).toHaveValue('23000');
  await expect(page.getByRole('dialog', { name: '同步成功' })).toBeHidden();
});

test('a cloud notification pulls a newer version without posting an upload', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('work-encourager-auth-v1', JSON.stringify({
      token: 'receiver-token', username: '在线设备', account: 'receiver',
    }));
  });
  let sendNotification!: () => void;
  const notification = new Promise<void>((resolve) => { sendNotification = resolve; });
  await page.route('**/api/data/events', async (route) => {
    expect(route.request().headers().authorization).toBe('Bearer receiver-token');
    await notification;
    await route.fulfill({ contentType: 'text/event-stream', body: 'event: changed\ndata: {}\n\n' });
  });
  const methods: string[] = [];
  await page.route(/\/api\/data(?:\?version=\w+)?$/, async (route) => {
    methods.push(route.request().method());
    const data = methods.length === 1 ? null : {
      expenses: [{ id: 'remote', date: '2026-11-04', amount: 42, category: 'food', note: '另一台设备新增' }],
    };
    await route.fulfill({ json: { data, version: String(methods.length) } });
  });
  await openAtWorkday(page);
  await expect.poll(() => methods).toEqual(['GET']);
  await page.locator('.desktop-nav').getByRole('button', { name: '记账' }).click();
  sendNotification();
  await expect(page.getByText('另一台设备新增')).toBeVisible();
  expect(methods).toEqual(['GET', 'GET']);
});

test('automatic sync checks the latest version after an hour without a notification', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('work-encourager-auth-v1', JSON.stringify({
      token: 'hourly-token', username: '测试用户', account: 'hourly',
    }));
  });
  const checks: Array<string | null> = [];
  await page.route(/\/api\/data(?:\?version=\w+)?$/, async (route) => {
    expect(route.request().method()).toBe('GET');
    const version = new URL(route.request().url()).searchParams.get('version');
    checks.push(version);
    await route.fulfill({ json: version ? { unchanged: true, version } : { data: null, version: 'first' } });
  });
  await openAtWorkday(page);
  await expect.poll(() => checks).toEqual([null]);
  await page.clock.fastForward(60 * 60 * 1000);
  await expect.poll(() => checks).toEqual([null, 'first']);
});

test('switching accounts keeps offline changes with their original account', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', { value: false });
    localStorage.setItem('work-encourager-auth-v1', JSON.stringify({
      token: 'original-token', username: '原账号', account: 'original',
    }));
    localStorage.setItem('work-encourager-v1', JSON.stringify({
      settings: { monthlySalary: 23000 },
      cloudSync: { account: 'original', at: 100, pending: true },
    }));
  });
  await page.route('**/api/auth/login', async (route) => {
    const { account } = route.request().postDataJSON();
    await route.fulfill({ json: { account, token: `${account}-new-token`, username: account } });
  });
  await openAtWorkday(page);
  async function logout(username: string) {
    await page.getByRole('button', { name: username, exact: true }).click();
    await page.getByRole('button', { name: '确认退出' }).click();
  }
  async function login(account: string) {
    await page.getByRole('button', { name: '登录', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '登录到云端' });
    await dialog.getByLabel('登录账号').fill(account);
    await dialog.getByLabel('密码').fill('test-password');
    await dialog.getByRole('button', { name: '登录', exact: true }).click();
    await expect(dialog).toBeHidden();
  }
  async function expectSalary(value: string) {
    await page.getByRole('button', { name: '设置', exact: true }).click();
    await expect(page.getByLabel('固定月薪（元）')).toHaveValue(value);
    await page.getByRole('button', { name: '关闭弹窗' }).click();
  }
  await logout('原账号');
  await login('other');
  await expectSalary('15000');
  await logout('other');
  await login('original');
  await expectSalary('23000');
  await expect(page.locator('.sync-button')).toContainText('待同步');
});

test('ledger creates records when randomUUID is unavailable on insecure HTTP', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, 'randomUUID', {
      configurable: true,
      value: undefined,
    });
  });
  await openAtWorkday(page);
  await page.locator('.desktop-nav').getByRole('button', { name: '记账' }).click();
  await page.getByRole('button', { name: '记一笔', exact: true }).click();
  await page.getByLabel('消费金额（元）').fill('18');
  await page.getByRole('radio', { name: '饮食', exact: true }).check();
  await page.getByLabel('备注（选填）').fill('HTTP 新增测试');
  await page.getByRole('button', { name: '保存支出' }).click();
  await expect(page.locator('.expense-item')).toContainText('HTTP 新增测试');
});

test('mobile layout stays within the viewport and bottom navigation works', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openAtWorkday(page);
  await expect(page.locator('.mobile-nav')).toBeVisible();
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(fits).toBe(true);
  await page.screenshot({ path: 'artifacts/dashboard-mobile.png', fullPage: true });
  await page.locator('.mobile-nav').getByRole('button', { name: '日历' }).click();
  await expect(page.getByRole('heading', { name: '日历与时段调整' })).toBeVisible();
  await expect(page.locator('.day-panel')).toBeVisible();

  await page.locator('.mobile-nav').getByRole('button', { name: '记账' }).click();
  await page.getByRole('button', { name: '记一笔', exact: true }).click();
  await page.getByLabel('消费金额（元）').fill('28');
  await page.getByRole('radio', { name: '交通', exact: true }).check();
  await page.getByLabel('备注（选填）').fill('地铁通勤');
  await page.getByRole('button', { name: '保存支出' }).click();
  await expect(page.locator('.expense-item')).toContainText('地铁通勤');
  const ledgerFits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(ledgerFits).toBe(true);
  await page.screenshot({ path: 'artifacts/ledger-mobile.png', fullPage: true });

  await page.locator('.mobile-nav').getByRole('button', { name: '换算' }).click();
  await page.getByLabel('物品价格（元）').fill('99');
  await expect(page.locator('.work-duration')).toBeVisible();
  const converterFits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(converterFits).toBe(true);
  await page.screenshot({ path: 'artifacts/converter-mobile.png', fullPage: true });
});

test('layout adapts to a narrow pane, landscape and the desktop navigation breakpoint', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('work-encourager-auth-v1', JSON.stringify({
      token: 'responsive-test',
      account: 'responsive-test',
      username: '很长的测试用户名'.repeat(10),
    }));
  });
  await page.setViewportSize({ width: 320, height: 650 });
  await openAtWorkday(page);
  const metrics = page.locator('.earning-metrics');
  const progress = metrics.locator('.progress-metric');
  await expect(metrics).toHaveCSS('grid-template-columns', /^\S+ \S+$/);
  await expect(progress).toHaveCSS('grid-column', '1 / -1');

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(metrics).toHaveCSS('grid-template-columns', /^\S+ \S+ \S+$/);
  await page.setViewportSize({ width: 844, height: 390 });
  const mobileNav = page.locator('.mobile-nav');
  await expect(mobileNav).toBeVisible();
  await expect(mobileNav.getByRole('button', { name: '记账' })).toHaveCSS('flex-direction', 'row');
  await mobileNav.getByRole('button', { name: '记账' }).click();

  await page.getByRole('button', { name: '设置', exact: true }).click();
  const settings = page.getByRole('dialog', { name: '排班与薪资设置' });
  await expect(settings).toBeInViewport({ ratio: 1 });
  await settings.getByRole('button', { name: '保存并重新计算' }).click();
  await expect(settings).toHaveCount(0);

  await page.setViewportSize({ width: 1001, height: 700 });
  await expect(page.locator('.desktop-nav')).toBeVisible();
  await expect(mobileNav).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1001);
});

test.describe('touch layout', () => {
  test.use({ hasTouch: true, isMobile: true });

  test('keeps phone dashboards on one screen and lets settings scroll', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openAtWorkday(page);
    await page.getByRole('button', { name: '显示所有金额' }).first().click();

    const phoneViewports = [
      { width: 320, height: 568 },
      { width: 360, height: 640 },
      { width: 390, height: 780 },
      { width: 640, height: 360 },
      { width: 844, height: 390 },
    ];
    for (const viewport of phoneViewports) {
      await page.setViewportSize(viewport);
      const shortcuts = page.locator('.dashboard-shortcuts');
      const navigation = page.locator('.mobile-nav');
      await expect(shortcuts).toBeInViewport({ ratio: 1 });
      const shortcutBox = await shortcuts.boundingBox();
      const navigationBox = await navigation.boundingBox();
      expect(shortcutBox!.y + shortcutBox!.height).toBeLessThanOrEqual(navigationBox!.y);
      const span = await page.evaluate(() => {
        const root = document.documentElement;
        return { width: root.scrollWidth - root.clientWidth, height: root.scrollHeight - root.clientHeight };
      });
      expect(span).toEqual({ width: 0, height: 0 });
    }

    await page.getByRole('button', { name: '设置', exact: true }).click();
    const settings = page.getByRole('dialog', { name: '排班与薪资设置' });
    const panel = settings.locator('.modal-panel');
    await expect(panel).toHaveCSS('scrollbar-width', 'none');
    await settings.getByRole('button', { name: '保存并重新计算' }).scrollIntoViewIfNeeded();
    expect(await panel.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    await settings.getByRole('button', { name: '保存并重新计算' }).click();
    await expect(settings).toHaveCount(0);
  });
});

test('mouse wheel over the amount input does not silently change it', async ({ page }) => {
  await openAtWorkday(page);
  await page.locator('.desktop-nav').getByRole('button', { name: '记账' }).click();
  await page.getByRole('button', { name: '记一笔', exact: true }).click();

  const amount = page.getByLabel('消费金额（元）');
  await amount.fill('38.7');
  const box = await amount.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.wheel(0, 100);

  await expect.poll(() => amount.inputValue()).toBe('38.7');
  await page.getByRole('button', { name: '保存支出' }).click();
  await page.getByRole('button', { name: '显示所有金额' }).click();
  await expect(page.locator('.expense-item .expense-amount')).toContainText('38.70');
});

test('ledger saves cents on the first entry with a decimal keyboard', async ({ page }) => {
  await openAtWorkday(page);
  await page.locator('.desktop-nav').getByRole('button', { name: '记账' }).click();
  await page.getByRole('button', { name: '记一笔', exact: true }).click();

  const amount = page.getByLabel('消费金额（元）');
  await amount.pressSequentially('22.');
  await expect(amount).toHaveValue('22.');
  await amount.pressSequentially('45');
  await expect(amount).toHaveValue('22.45');
  await page.getByRole('button', { name: '保存支出' }).click();
  await page.getByRole('button', { name: '显示所有金额' }).click();
  await expect(page.locator('.expense-item .expense-amount')).toContainText('22.45');

  await page.getByRole('button', { name: '记一笔', exact: true }).click();
  await amount.fill('22.456');
  await page.getByRole('button', { name: '保存支出' }).click();
  await expect(page.getByRole('alert')).toContainText('最多保留两位小数');
});
