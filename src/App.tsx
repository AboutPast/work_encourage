import { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Calculator,
  Eye,
  EyeOff,
  House,
  LogIn,
  ReceiptText,
  RefreshCw,
  Settings2,
  ShieldCheck,
  User,
} from 'lucide-react';
import { Dashboard } from './components/Dashboard';
import { CalendarView } from './components/CalendarView';
import { ConverterView } from './components/ConverterView';
import { LedgerView } from './components/LedgerView';
import { SettingsModal } from './components/SettingsModal';
import { AuthModal } from './components/AuthModal';
import { Modal } from './components/Modal';
import { downloadDataBackup } from './dataTransfer';
import { loadAppState, normalizeAppData, readStoredAppState, saveAppState, type LocalAppState } from './storage';
import { applyAndroidUpdate, checkAndroidUpdate, type AndroidUpdate } from './androidUpdates';
import { clearAuth, loadAuth } from './auth';
import type { AuthInfo } from './auth';
import { ApiError, fetchCloudData, syncCloudData } from './api';
import type { AppData, DayException, Expense, Income, RecordList, Settings } from './types';

type View = 'dashboard' | 'ledger' | 'calendar' | 'converter';
type CloudAction = 'sync' | 'restore';
type SyncResult = {
  title: string;
  description: string;
  action?: 'login' | 'sync' | 'retry-sync' | 'retry-restore';
};

const navigation = [
  { id: 'dashboard' as const, label: '首页', icon: House },
  { id: 'ledger' as const, label: '记账', icon: ReceiptText },
  { id: 'calendar' as const, label: '日历', icon: CalendarDays },
  { id: 'converter' as const, label: '换算', icon: Calculator },
];

function saveRecord<T extends { id: string; updatedAt?: number }>(records: T[], record: T) {
  const previous = records.find((item) => item.id === record.id);
  const updated = { ...record, updatedAt: Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1) };
  return previous ? records.map((item) => item.id === record.id ? updated : item) : [...records, updated];
}

export default function App() {
  const [initialStored] = useState(readStoredAppState);
  const [local, setLocal] = useState(() => loadAppState(initialStored));
  const currentLocal = useRef(local);
  const currentStored = useRef(initialStored);
  const { data } = local;
  const [now, setNow] = useState(() => new Date());
  const [view, setView] = useState<View>('dashboard');
  const [visible, setVisible] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [auth, setAuth] = useState(loadAuth);
  const currentAuth = useRef(auth);
  const [authOpen, setAuthOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [syncing, setSyncing] = useState<CloudAction | null>(null);
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null);
  const [androidUpdate, setAndroidUpdate] = useState<AndroidUpdate>();
  const [updateStatus, setUpdateStatus] = useState<'idle' | 'applying' | 'failed'>('idle');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateCheckMessage, setUpdateCheckMessage] = useState('');

  const lastSync = !auth || local.lastSync?.account === auth.account ? local.lastSync : undefined;
  const pending = local.pending || !lastSync;
  const syncButtonLabel = syncing ? '同步处理中…' : '立即同步';

  function applyLocal(next: LocalAppState, stored: string | null) {
    currentLocal.current = next;
    currentStored.current = stored;
    setLocal(next);
  }

  function readLatestLocal(stored: string | null) {
    if (stored !== currentStored.current) applyLocal(loadAppState(stored), stored);
    return currentLocal.current;
  }

  function setData(update: (data: AppData) => AppData) {
    const current = readLatestLocal(readStoredAppState());
    const data = update(current.data);
    if (data === current.data) return;
    const next = { ...current, data, pending: true };
    applyLocal(next, saveAppState(next) ?? currentStored.current);
  }

  useEffect(() => {
    if (readStoredAppState() !== currentStored.current) return;
    // Persist IDs assigned while loading older local records so sync retries reuse them.
    currentStored.current = saveAppState(currentLocal.current) ?? currentStored.current;
  }, []);

  useEffect(() => {
    let active = true;
    function checkOnOpen() {
      if (document.visibilityState !== 'visible') return;
      void checkAndroidUpdate().then(
        update => { if (active && update) setAndroidUpdate(current => current ?? update); },
        error => console.warn('Android update check failed', error),
      );
    }
    checkOnOpen();
    document.addEventListener('visibilitychange', checkOnOpen);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', checkOnOpen);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const update = () => setNow(new Date());
    const timer = window.setInterval(update, 250);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  function changeView(next: View) {
    setView(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function saveSettings(settings: Settings) {
    setData((current) => {
      const keys = Object.keys(settings) as (keyof Settings)[];
      if (keys.every((key) => current.settings[key] === settings[key])) return current;
      return {
        ...current,
        settings,
        settingsUpdatedAt: Math.max(Date.now(), (current.settingsUpdatedAt ?? 0) + 1),
      };
    });
    setSettingsOpen(false);
  }

  function importData(imported: AppData) {
    setData(() => imported);
    setSettingsOpen(false);
    setToast('备份导入成功，设置、排班和收支记录已恢复。');
  }

  function handleLogin(info: AuthInfo) {
    currentAuth.current = info;
    setAuth(info);
    setToast(`欢迎回来，${info.username}。`);
  }

  function signOut() {
    clearAuth();
    currentAuth.current = null;
    setAuth(null);
    setLogoutOpen(false);
  }

  function handleLogout() {
    signOut();
    setToast('已退出登录。');
  }

  function dismissAndroidUpdate() {
    if (updateStatus === 'applying') return;
    setAndroidUpdate(undefined);
    setUpdateStatus('idle');
  }

  async function checkUpdateFromSettings() {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    setUpdateCheckMessage('正在检查更新…');
    try {
      const update = await checkAndroidUpdate();
      if (update) {
        setAndroidUpdate(current => current ?? update);
        setUpdateCheckMessage('');
      } else {
        setUpdateCheckMessage('当前已是最新版本。');
      }
    } catch (error) {
      console.warn('Android update check failed', error);
      setUpdateCheckMessage('检查更新失败，请检查网络后重试。');
    } finally {
      setCheckingUpdate(false);
    }
  }

  async function confirmAndroidUpdate() {
    if (androidUpdate?.kind !== 'bundle' || updateStatus === 'applying') return;
    setUpdateStatus('applying');
    try {
      await applyAndroidUpdate(androidUpdate);
      setAndroidUpdate(undefined);
      setUpdateStatus('idle');
    } catch (error) {
      console.warn('Android update failed', error);
      setUpdateStatus('failed');
    }
  }

  async function transferCloudData(action: CloudAction) {
    if (!auth || syncing) return;
    const restoring = action === 'restore';
    if (restoring && !window.confirm(
      '从云端恢复会覆盖当前设备上的全部设置、排班和收支记录，且无法撤销。\n\n是否继续？',
    )) return;
    const storedAtStart = readStoredAppState();
    const localAtStart = readLatestLocal(storedAtStart);
    const label = restoring ? '恢复' : '同步';
    setSyncing(action);
    try {
      const cloud = restoring
        ? await fetchCloudData(auth.token)
        : await syncCloudData(auth.token, localAtStart.data);
      if (currentAuth.current !== auth) return;
      if (currentLocal.current !== localAtStart) {
        setSyncResult({
          title: `${label}待完成`,
          description: '本机数据在操作期间有更新。请点击「立即同步」，合并最新记录。',
          action: 'sync',
        });
        return;
      }
      const storedNow = readStoredAppState();
      if (storedNow !== storedAtStart) {
        readLatestLocal(storedNow);
        setSyncResult({
          title: `${label}待完成`,
          description: '已载入其他标签页刚保存的数据。请点击「立即同步」，合并最新记录。',
          action: 'sync',
        });
        return;
      }
      const next = {
        data: normalizeAppData(cloud),
        lastSync: restoring ? localAtStart.lastSync : { account: auth.account, at: Date.now() },
        pending: false,
      };
      const saved = saveAppState(next);
      if (!saved) {
        setSyncResult({
          title: `${label}失败`,
          description: '浏览器无法保存数据。请确认此页面可以使用本地存储，然后重试。',
        });
        return;
      }
      applyLocal(next, saved);
      setSyncResult({
        title: `${label}成功`,
        description: restoring ? '已从云端恢复数据。' : '已合并本机和云端数据，并保存到两端。',
      });
    } catch (error) {
      if (currentAuth.current !== auth) return;
      const title = `${label}失败`;
      if (error instanceof ApiError && (error.status === 401 || error.code === 'USER_NOT_FOUND')) {
        signOut();
        setSyncResult({ title, description: '登录已失效，请重新登录后再试。', action: 'login' });
      } else if (error instanceof ApiError && error.code === 'NO_CLOUD_DATA') {
        setSyncResult({
          title,
          description: '这个账号还没有云端备份。可以点击「立即同步」创建第一份备份。',
          action: 'sync',
        });
      } else {
        const description = error instanceof ApiError && error.code === 'NETWORK_ERROR'
          ? '暂时无法连接服务器。请检查网络，恢复连接后重试。'
          : '暂时无法完成操作，请稍后重试。';
        setSyncResult({ title, description, action: restoring ? 'retry-restore' : 'retry-sync' });
      }
    } finally {
      setSyncing(null);
    }
  }

  function saveExpense(expense: Expense) {
    setData((current) => ({ ...current, expenses: saveRecord(current.expenses, expense) }));
  }

  function saveIncome(income: Income) {
    setData((current) => ({ ...current, incomes: saveRecord(current.incomes, income) }));
  }

  function deleteRecord(list: RecordList, id: string) {
    setData((current) => {
      const record = current[list].find((item) => item.id === id);
      if (!record) return current;
      const deletions = current.deletedRecords?.[list] ?? [];
      const previous = deletions.find((item) => item.id === id);
      const updatedAt = Math.max(Date.now(), (record.updatedAt ?? 0) + 1, (previous?.updatedAt ?? 0) + 1);
      return {
        ...current,
        [list]: current[list].filter((item) => item.id !== id),
        deletedRecords: {
          ...current.deletedRecords,
          [list]: [...deletions.filter((item) => item.id !== id), { id, updatedAt }],
        },
      };
    });
  }

  function deleteExpense(id: string) {
    deleteRecord('expenses', id);
  }

  function deleteIncome(id: string) {
    deleteRecord('incomes', id);
  }

  function upsertException(exception: DayException) {
    setData((current) => ({ ...current, exceptions: saveRecord(current.exceptions, exception) }));
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">跳到主要内容</a>
      <header className="app-header">
        <div className="header-inner">
          <button type="button" className="brand" onClick={() => changeView('dashboard')} aria-label="上班鼓励器首页">
            <img className="brand-mark" src="/app-icon.png" alt="" width={43} height={43} />
            <span>
              <strong>上班鼓励器</strong>
              <small>WORK A LITTLE, DREAM A LOT</small>
            </span>
          </button>

          <nav className="desktop-nav" aria-label="主要导航">
            {navigation.map(({ id, label, icon: Icon }) => (
              <button type="button" key={id} className={view === id ? 'active' : ''} onClick={() => changeView(id)} aria-current={view === id ? 'page' : undefined}>
                <Icon size={17} aria-hidden="true" /> {label}
              </button>
            ))}
          </nav>

          <div className="header-actions">
            {auth && (
              <button
                type="button"
                className="sync-button"
                onClick={() => void transferCloudData('sync')}
                disabled={syncing !== null}
                aria-label={syncButtonLabel}
                title={pending ? `${syncButtonLabel} · 待同步` : syncButtonLabel}
              >
                <RefreshCw size={18} aria-hidden="true" />
                <span>{syncButtonLabel}{pending && !syncing ? ' · 待同步' : ''}</span>
                {pending && <i className="sync-pending-dot" aria-hidden="true" />}
              </button>
            )}
            <button type="button" className="privacy-button" onClick={() => setVisible((current) => !current)} aria-label={visible ? '隐藏所有金额' : '显示所有金额'}>
              {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              <span>{visible ? '隐藏金额' : '显示金额'}</span>
            </button>
            {auth ? (
              <button
                type="button"
                className="settings-button"
                aria-haspopup="dialog"
                onClick={() => setLogoutOpen(true)}
                title={`已登录：${auth.username}，点击打开退出确认`}
              >
                <User size={18} aria-hidden="true" /> <span>{auth.username}</span>
              </button>
            ) : (
              <button type="button" className="settings-button" onClick={() => setAuthOpen(true)}>
                <LogIn size={18} aria-hidden="true" /> <span>登录</span>
              </button>
            )}
            <button type="button" className="settings-button" aria-label="设置" onClick={() => {
              readLatestLocal(readStoredAppState());
              setUpdateCheckMessage('');
              setSettingsOpen(true);
            }}>
              <Settings2 size={18} aria-hidden="true" /> <span>设置</span>
            </button>
          </div>
        </div>
      </header>

      {view === 'dashboard' && (
        <Dashboard
          data={data}
          now={now}
          visible={visible}
          onTogglePrivacy={() => setVisible((current) => !current)}
          onOpenConverter={() => changeView('converter')}
          onOpenCalendar={() => changeView('calendar')}
        />
      )}
      {view === 'ledger' && (
        <LedgerView
          settings={data.settings}
          exceptions={data.exceptions}
          expenses={data.expenses}
          incomes={data.incomes}
          now={now}
          visible={visible}
          onTogglePrivacy={() => setVisible((current) => !current)}
          onSaveExpense={saveExpense}
          onDeleteExpense={deleteExpense}
          onSaveIncome={saveIncome}
          onDeleteIncome={deleteIncome}
        />
      )}
      {view === 'calendar' && (
        <CalendarView
          settings={data.settings}
          exceptions={data.exceptions}
          expenses={data.expenses}
          incomes={data.incomes}
          now={now}
          visible={visible}
          onUpsert={upsertException}
          onDelete={(id) => deleteRecord('exceptions', id)}
          onSaveExpense={saveExpense}
          onSaveIncome={saveIncome}
          onDeleteExpense={deleteExpense}
          onDeleteIncome={deleteIncome}
        />
      )}
      {view === 'converter' && (
        <ConverterView settings={data.settings} exceptions={data.exceptions} now={now} visible={visible} />
      )}

      <footer className="app-footer">
        <ShieldCheck size={16} aria-hidden="true" />
        <span>数据保存在当前设备 · 可通过 JSON 备份迁移 · 自动计薪与收支统计</span>
      </footer>

      <nav className="mobile-nav" aria-label="移动端主要导航">
        {navigation.map(({ id, label, icon: Icon }) => (
          <button type="button" key={id} className={view === id ? 'active' : ''} onClick={() => changeView(id)} aria-current={view === id ? 'page' : undefined}>
            <Icon size={21} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {settingsOpen && (
        <SettingsModal
          onCheckUpdate={checkUpdateFromSettings}
          checkingUpdate={checkingUpdate}
          updateCheckMessage={updateCheckMessage}
          settings={data.settings}
          visible={visible}
          auth={auth}
          onSave={saveSettings}
          onExport={() => downloadDataBackup(data)}
          onImport={importData}
          onSync={() => void transferCloudData('sync')}
          onRestore={() => void transferCloudData('restore')}
          onLogin={() => setAuthOpen(true)}
          syncing={syncing}
          pending={pending}
          lastSync={lastSync}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {authOpen && (
        <AuthModal
          onClose={() => setAuthOpen(false)}
          onLogin={handleLogin}
        />
      )}
      {logoutOpen && (
        <Modal title="退出登录" description="确定要退出当前账号吗？" onClose={() => setLogoutOpen(false)}>
          <div className="modal-actions">
            <button type="button" className="button secondary" onClick={() => setLogoutOpen(false)} autoFocus>取消</button>
            <button type="button" className="button primary" onClick={handleLogout}>确认退出</button>
          </div>
        </Modal>
      )}
      {syncResult && (
        <Modal title={syncResult.title} description={syncResult.description} onClose={() => setSyncResult(null)}>
          <div className="modal-actions">
            <button type="button" className={syncResult.action ? 'button secondary' : 'button primary'} onClick={() => setSyncResult(null)}>确定</button>
            {syncResult.action && (
              <button type="button" className="button primary" onClick={() => {
                setSyncResult(null);
                if (syncResult.action === 'login') setAuthOpen(true);
                else void transferCloudData(syncResult.action === 'retry-restore' ? 'restore' : 'sync');
              }}>
                {syncResult.action === 'login' ? '重新登录' : syncResult.action === 'sync' ? '立即同步' : '重试'}
              </button>
            )}
          </div>
        </Modal>
      )}
      {androidUpdate && (
        <Modal
          title="发现新版本"
          description={androidUpdate.kind === 'apk'
            ? `${androidUpdate.nativeVersion}。下载后请通过 Android 安装界面覆盖安装。`
            : `${androidUpdate.nativeVersion} · 热更新 ${androidUpdate.version}。更新成功后 App 会重新加载。`}
          onClose={dismissAndroidUpdate}
        >
          {androidUpdate.releaseNotes.length > 0 ? (
            <ul className="update-notes" aria-label="更新内容">
              {androidUpdate.releaseNotes.map((note, index) => <li key={index}>{note}</li>)}
            </ul>
          ) : (
            <p className="update-notes">更新说明暂缺。</p>
          )}
          {updateStatus === 'applying' && <p role="status">正在下载并应用更新…</p>}
          {updateStatus === 'failed' && <p role="alert">更新失败，请检查网络或联系管理员。</p>}
          <div className="modal-actions">
            <button type="button" className="button secondary" onClick={dismissAndroidUpdate} disabled={updateStatus === 'applying'} autoFocus>稍后</button>
            {androidUpdate.kind === 'apk' ? (
              <a className="button primary" href={androidUpdate.url}>下载 APK</a>
            ) : (
              <button type="button" className="button primary" onClick={confirmAndroidUpdate} disabled={updateStatus === 'applying'}>立即更新</button>
            )}
          </div>
        </Modal>
      )}
      {toast && <div className="toast app-toast" role="status">{toast}</div>}
    </div>
  );
}
