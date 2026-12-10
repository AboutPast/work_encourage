import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import { CloudDownload, Download, LogIn, RefreshCw, Upload } from 'lucide-react';
import { version as webVersion } from '../../package.json';
import { Modal } from './Modal';
import { readAndroidVersion } from '../androidUpdates';
import { parseDataBackup } from '../dataTransfer';
import { stopNumberStepKeys, stopNumberWheel } from '../numberInput';
import type { LocalAppState } from '../storage';
import type { AppData, Settings } from '../types';
import type { AuthInfo } from '../auth';

const MAX_BACKUP_BYTES = 10 * 1024 * 1024;

interface SettingsModalProps {
  onCheckUpdate: () => void;
  checkingUpdate: boolean;
  updateCheckMessage: string;
  settings: Settings;
  visible: boolean;
  auth: AuthInfo | null;
  onSave: (settings: Settings) => void;
  onExport: () => Promise<string>;
  onImport: (data: AppData) => void;
  onSync: () => void;
  onRestore: () => void;
  onLogin: () => void;
  syncing: 'sync' | 'restore' | null;
  pending: boolean;
  lastSync: LocalAppState['lastSync'];
  syncError: string;
  expired: boolean;
  onClose: () => void;
}

export function SettingsModal({
  onCheckUpdate,
  checkingUpdate,
  updateCheckMessage,
  settings,
  visible,
  auth,
  onSave,
  onExport,
  onImport,
  onSync,
  onRestore,
  onLogin,
  syncing,
  pending,
  lastSync,
  syncError,
  expired,
  onClose,
}: SettingsModalProps) {
  const [changes, setChanges] = useState<Partial<Settings>>({});
  const draft = { ...settings, ...changes };
  const lastSyncDate = lastSync ? new Date(lastSync.at) : undefined;
  const [error, setError] = useState('');
  const [transferMessage, setTransferMessage] = useState('');
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [pastedJson, setPastedJson] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const isAndroid = Capacitor.getPlatform() === 'android';
  const [version, setVersion] = useState(isAndroid ? '读取中…' : webVersion);

  useEffect(() => {
    if (!isAndroid) return;
    let active = true;
    void readAndroidVersion().then(
      current => { if (active) setVersion(current ?? '无法读取'); },
      () => { if (active) setVersion('无法读取'); },
    );
    return () => { active = false; };
  }, [isAndroid]);

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    setChanges((current) => {
      const changes = { ...current, [key]: value };
      if (value === settings[key]) delete changes[key];
      return changes;
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (draft.monthlySalary <= 0) return setError('月薪需要大于 0 元。');
    if (draft.workEnd <= draft.workStart) return setError('下班时间需要晚于上班时间。');
    if (!draft.includeLunch) {
      if (draft.lunchEnd <= draft.lunchStart) return setError('午休结束时间需要晚于开始时间。');
      if (draft.lunchStart < draft.workStart || draft.lunchEnd > draft.workEnd) {
        return setError('午休时段需要位于上下班时段内。');
      }
    }
    if (draft.overtimeMultiplier <= 0) return setError('加班倍率需要大于 0。');
    if (draft.workMode === 'alternate') {
      const [year, month, day] = draft.alternateAnchor.split('-').map(Number);
      if (new Date(year, month - 1, day).getDay() !== 1) {
        return setError('大小周锚点需要选择某个周一，该周周六为工作日。');
      }
    }
    onSave(draft);
  }

  async function exportBackup() {
    setExporting(true);
    setTransferMessage('');
    try {
      const filename = await onExport();
      setTransferMessage(`已导出 ${filename}，请将文件妥善保存。`);
    } catch {
      setTransferMessage('导出失败，请检查浏览器下载或系统分享权限后重试。');
    } finally {
      setExporting(false);
    }
  }

  function importBackupFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void importBackup(file);
  }

  async function importBackup(source: Blob) {
    if (source.size > MAX_BACKUP_BYTES) {
      setTransferMessage('导入失败：备份大小不能超过 10 MB。');
      return;
    }

    setImporting(true);
    setTransferMessage('');
    try {
      const imported = parseDataBackup(await source.text());
      const confirmed = window.confirm(
        `导入会覆盖当前设备上的全部设置、排班和收支记录，且无法撤销。\n\n`
        + `备份包含 ${imported.exceptions.length} 条排班调整、${imported.expenses.length} 条支出和 ${imported.incomes.length} 条收入。\n\n是否继续？`,
      );
      if (!confirmed) return;
      onImport(imported);
    } catch (cause) {
      setTransferMessage(`导入失败：${cause instanceof Error ? cause.message : '无法读取备份，请重试。'}`);
    } finally {
      setImporting(false);
    }
  }

  return (
    <Modal title="排班与薪资设置" description="修改后会自动重新计算收入、盈亏与工作时长。" onClose={onClose} wide>
      <form onSubmit={submit} className="settings-form">
        <div className="field-help">
          <span aria-live="polite">当前版本 {isAndroid ? (
            <button type="button" className="link-button" onClick={onCheckUpdate} disabled={checkingUpdate} aria-label={`当前版本 ${version}，检查更新`}>
              {version}
            </button>
          ) : version}</span>
          {isAndroid && <p role="status">{updateCheckMessage || '点击版本号检查更新。'}</p>}
        </div>
        <section className="form-section">
          <h3>薪资规则</h3>
          <div className="form-grid two-columns">
            <label className="field">
              <span>固定月薪（元）</span>
              <input
                type={visible ? 'number' : 'password'}
                inputMode="decimal"
                min="0"
                step="100"
                value={draft.monthlySalary}
                onChange={(event) => update('monthlySalary', Number(event.target.value))}
                onWheel={stopNumberWheel}
                onKeyDown={stopNumberStepKeys}
                required
              />
            </label>
            <label className="field">
              <span>默认加班倍率</span>
              <input
                type="number"
                min="0.1"
                step="0.1"
                value={draft.overtimeMultiplier}
                onChange={(event) => update('overtimeMultiplier', Number(event.target.value))}
                onWheel={stopNumberWheel}
                onKeyDown={stopNumberStepKeys}
                required
              />
            </label>
          </div>
          <p className="field-help">基准秒薪 = 固定月薪 ÷ 当月默认排班计薪秒数。</p>
        </section>

        <section className="form-section">
          <h3>每日排班</h3>
          <div className="form-grid two-columns">
            <label className="field">
              <span>上班时间</span>
              <input type="time" value={draft.workStart} onChange={(event) => update('workStart', event.target.value)} required />
            </label>
            <label className="field">
              <span>下班时间</span>
              <input type="time" value={draft.workEnd} onChange={(event) => update('workEnd', event.target.value)} required />
            </label>
            <label className="field">
              <span>午休开始</span>
              <input type="time" value={draft.lunchStart} onChange={(event) => update('lunchStart', event.target.value)} required />
            </label>
            <label className="field">
              <span>午休结束</span>
              <input type="time" value={draft.lunchEnd} onChange={(event) => update('lunchEnd', event.target.value)} required />
            </label>
          </div>
          <label className="switch-row">
            <span>
              <strong>午休时间计入薪资</strong>
              <small>开启后，午休期间金额也会持续增长</small>
            </span>
            <span className="switch-control">
              <input
                type="checkbox"
                checked={draft.includeLunch}
                onChange={(event) => update('includeLunch', event.target.checked)}
              />
              <span aria-hidden="true" />
            </span>
          </label>
        </section>

        <section className="form-section">
          <h3>每周工作日</h3>
          <div className="schedule-options" role="radiogroup" aria-label="每周工作日">
            {([
              ['double', '双休', '周一至周五'],
              ['single', '单休', '周一至周六'],
              ['alternate', '大小周', '隔周周六上班'],
            ] as const).map(([value, label, detail]) => (
              <label className={`schedule-option ${draft.workMode === value ? 'selected' : ''}`} key={value}>
                <input
                  type="radio"
                  name="work-mode"
                  value={value}
                  checked={draft.workMode === value}
                  onChange={() => update('workMode', value)}
                />
                <strong>{label}</strong>
                <small>{detail}</small>
              </label>
            ))}
          </div>
          {draft.workMode === 'alternate' && (
            <label className="field anchor-field">
              <span>大小周锚点（该周周六上班）</span>
              <input
                type="date"
                value={draft.alternateAnchor}
                onChange={(event) => update('alternateAnchor', event.target.value)}
                required
              />
              <small>请选择某个周一，之后每两周循环一次。</small>
            </label>
          )}
        </section>

        <section className="form-section data-backup-section">
          <div>
            <h3>云端同步</h3>
            <p className="field-help">
              {auth
                ? `${auth.username}（${auth.account}） · 同账号在线设备会自动同步，离线修改会在恢复联网后补传。`
                : '登录后，同账号在线设备会自动同步。'}
            </p>
          </div>
          <div className="sync-status" role="status">
            <strong>{expired ? '登录已失效' : syncing ? '处理中…' : pending ? '待同步' : lastSync ? '本机已同步' : '尚未同步'}</strong>
            <span>
              上次同步成功时间{!auth && lastSync ? `（${lastSync.account}）` : ''}：
              {lastSyncDate
                ? <time dateTime={lastSyncDate.toISOString()}>{lastSyncDate.toLocaleString('zh-CN', { hour12: false })}</time>
                : '暂无'}
            </span>
          </div>
          {syncError && <p className="field-help" role="status">{syncError}</p>}
          <div className="backup-actions">
            {auth && !expired ? (
              <>
                <button
                  type="button"
                  className="button primary"
                  disabled={syncing !== null}
                  onClick={onSync}
                >
                  <RefreshCw size={17} aria-hidden="true" /> {syncing === 'sync' ? '同步中…' : '立即同步'}
                </button>
                <button
                  type="button"
                  className="button secondary"
                  disabled={syncing !== null}
                  onClick={onRestore}
                >
                  <CloudDownload size={17} aria-hidden="true" /> {syncing === 'restore' ? '恢复中…' : '从云端恢复'}
                </button>
              </>
            ) : (
              <button type="button" className="button primary" onClick={onLogin}>
                <LogIn size={17} aria-hidden="true" /> {expired ? '重新登录' : '登录以启用云端同步'}
              </button>
            )}
          </div>
          {auth && !expired && <p className="field-help">从云端恢复会覆盖本机数据，操作前需要确认。</p>}
        </section>

        <section className="form-section data-backup-section">
          <div>
            <h3>本地备份</h3>
            <p className="field-help">导出完整 JSON，可发送到其他设备导入，也适用于未来 APK 的数据迁移。</p>
          </div>
          <div className="backup-actions">
            <button type="button" className="button secondary" disabled={exporting || importing} onClick={exportBackup}>
              <Upload size={17} aria-hidden="true" /> {exporting ? '正在导出…' : '导出 JSON'}
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={importing || exporting}
              aria-controls="backup-import"
              aria-expanded={importOpen}
              onClick={() => setImportOpen((open) => !open)}
            >
              <Download size={17} aria-hidden="true" /> 导入 JSON
            </button>
          </div>
          <div className="backup-import" id="backup-import" hidden={!importOpen}>
            <div className="backup-actions">
              <button type="button" className="button secondary" disabled={importing || exporting} onClick={() => fileInput.current?.click()}>
                选择 JSON 文件
              </button>
            </div>
            <input
              ref={fileInput}
              hidden
              type="file"
              accept=".json,application/json"
              aria-label="选择 JSON 备份文件"
              onChange={importBackupFile}
            />
            <label className="field">
              <span>粘贴 JSON 数据</span>
              <textarea
                rows={5}
                spellCheck={false}
                autoCapitalize="off"
                value={pastedJson}
                onChange={(event) => setPastedJson(event.target.value)}
              />
            </label>
            <div className="backup-actions">
              <button
                type="button"
                className="button secondary"
                disabled={importing || exporting || !pastedJson.trim()}
                onClick={() => importBackup(new Blob([pastedJson]))}
              >
                导入粘贴内容
              </button>
            </div>
          </div>
          <p className="field-help">导入前会再次确认；确认后将覆盖当前设备的全部数据。备份为明文，请勿公开分享。</p>
          {transferMessage && <p className="transfer-message" role="status">{transferMessage}</p>}
        </section>

        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={onClose}>取消</button>
          <button type="submit" className="button primary">保存并重新计算</button>
        </div>
      </form>
    </Modal>
  );
}
