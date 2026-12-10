import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, fetchCloudData, syncCloudData } from './api';
import { AUTH_KEY, clearAuth, loadAuth, type AuthInfo } from './auth';
import { loadAppState, normalizeAppData, openAppStorage, readStoredAppState, saveAppState } from './storage';
import type { AppData } from './types';
import { useAutomaticSync, type SyncOutcome } from './useAutomaticSync';

type CloudAction = 'sync' | 'restore';
type SyncResult = {
  title: string;
  description: string;
  action?: 'login' | 'sync' | 'retry-sync' | 'retry-restore';
};

export function useCloudSync() {
  const [auth, setAuth] = useState(loadAuth);
  const [storage, setStorage] = useState(() => openAppStorage(auth?.account));
  const activeStorage = useRef(storage);
  const activeAuth = useRef(auth);
  const requestInFlight = useRef<object | null>(null);
  const [syncing, setSyncing] = useState<CloudAction | null>(null);
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null);
  const [automaticError, setAutomaticError] = useState('');
  const [expired, setExpired] = useState(false);

  const applyStorage = useCallback((next: typeof storage) => {
    activeStorage.current = next;
    setStorage(next);
  }, []);

  const refreshStorage = useCallback(() => {
    const current = activeStorage.current;
    const raw = readStoredAppState(current.key);
    if (raw !== current.raw) {
      const next = { ...current, raw, local: loadAppState(raw) };
      applyStorage(next);
      return next;
    }
    return current;
  }, [applyStorage]);

  const setSession = useCallback((next: AuthInfo | null) => {
    const previous = activeAuth.current;
    if (next?.token === previous?.token) return;
    activeAuth.current = next;
    requestInFlight.current = null;
    setAuth(next);
    setSyncing(null);
    setSyncResult(null);
    setExpired(false);
    setAutomaticError('');
    if (next?.account !== previous?.account) applyStorage(openAppStorage(next?.account));
  }, [applyStorage]);

  useEffect(() => {
    // Persist IDs assigned to legacy rows before the first request can be retried.
    const current = refreshStorage();
    const raw = saveAppState(current.key, current.local);
    if (raw !== null && raw !== current.raw) applyStorage({ ...current, raw });
    function onStorage(event: StorageEvent) {
      if (event.key === AUTH_KEY || event.key === null) setSession(loadAuth());
      if (event.key === activeStorage.current.key || event.key === null) refreshStorage();
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [applyStorage, refreshStorage, setSession]);

  function setData(update: (data: AppData) => AppData) {
    const current = refreshStorage();
    const data = update(current.local.data);
    if (data === current.local.data) return;
    const local = { ...current.local, data, revision: current.local.revision + 1 };
    const raw = saveAppState(current.key, local);
    if (raw === null) setAutomaticError('浏览器无法保存修改，请检查本地存储。');
    applyStorage({ ...current, raw: raw ?? current.raw, local });
  }

  function signOut() {
    clearAuth();
    setSession(null);
  }

  const transfer = useCallback(async (action: CloudAction, manual: boolean): Promise<SyncOutcome> => {
    const session = activeAuth.current;
    if (!session) return 'paused';
    if (requestInFlight.current) return 'busy';
    const restoring = action === 'restore';
    const label = restoring ? '恢复' : '同步';
    if (restoring && !window.confirm(
      '从云端恢复会覆盖当前设备上的全部设置、排班和收支记录，且无法撤销。\n\n是否继续？',
    )) return 'done';

    const before = refreshStorage();
    const { local } = before;
    const uploading = !restoring && (manual || local.revision !== local.syncedRevision);
    const request = {};
    requestInFlight.current = request;
    setSyncing(action);
    try {
      const remote = uploading
        ? await syncCloudData(session.token, local.data)
        : await fetchCloudData(session.token, restoring ? undefined : local.lastSync?.version);
      if (activeAuth.current !== session) return 'paused';
      if (refreshStorage() !== before) {
        if (manual) {
          setSyncResult({
            title: `${label}待完成`,
            description: '本机数据在操作期间有更新，待同步的修改已保留。',
            action: 'sync',
          });
        }
        return 'again';
      }
      setAutomaticError('');
      if ('unchanged' in remote) return 'done';
      if (restoring && !remote.data) throw new ApiError('云端暂无数据', 404, 'NO_CLOUD_DATA');

      const next = {
        data: remote.data ? normalizeAppData(remote.data) : local.data,
        lastSync: restoring ? local.lastSync && { ...local.lastSync, version: undefined }
          : { account: session.account, at: Date.now(), version: remote.version },
        revision: local.revision,
        syncedRevision: local.revision,
      };
      const raw = saveAppState(before.key, next);
      if (raw === null) throw new ApiError('浏览器无法保存数据，请检查本地存储后重试。', undefined, 'STORAGE_ERROR');
      applyStorage({ key: before.key, raw, local: next });
      if (manual) {
        setSyncResult({
          title: `${label}成功`,
          description: restoring ? '已从云端恢复数据。' : '已合并本机和云端数据，并保存到两端。',
        });
      }
      return 'done';
    } catch (error) {
      if (activeAuth.current !== session) return 'paused';
      const title = `${label}失败`;
      const api = error instanceof ApiError ? error : undefined;
      if (api?.status === 401 || api?.code === 'USER_NOT_FOUND') {
        setExpired(true);
        setAutomaticError('登录已失效，请重新登录以继续同步。');
        if (manual) setSyncResult({ title, description: '登录已失效，请重新登录后再试。', action: 'login' });
        return 'paused';
      }
      if (api?.code === 'NO_CLOUD_DATA') {
        setSyncResult({
          title,
          description: '这个账号还没有云端备份。可以点击「立即同步」创建第一份备份。',
          action: 'sync',
        });
        return 'done';
      }
      const description = api?.code === 'NETWORK_ERROR'
        ? restoring ? '暂时无法连接服务器，请在恢复连接后重试。'
          : '暂时无法连接服务器，恢复连接后会自动重试。'
        : api?.code === 'STORAGE_ERROR' ? api.message : '暂时无法完成操作，请稍后重试。';
      if (manual) setSyncResult({ title, description, action: restoring ? 'retry-restore' : 'retry-sync' });
      else setAutomaticError(description);
      return 'retry';
    } finally {
      if (requestInFlight.current === request) {
        requestInFlight.current = null;
        setSyncing(null);
      }
    }
  }, [applyStorage, refreshStorage]);

  const retryAutomatic = useCallback(() => transfer('sync', false), [transfer]);
  useAutomaticSync(expired ? undefined : auth?.token, storage.local.revision, retryAutomatic);

  return {
    data: storage.local.data,
    lastSync: storage.local.lastSync,
    pending: storage.local.revision !== storage.local.syncedRevision,
    auth, setSession, signOut, setData, refreshStorage,
    syncing, syncResult, setSyncResult, automaticError, expired,
    transferCloudData: (action: CloudAction) => transfer(action, true),
  };
}
