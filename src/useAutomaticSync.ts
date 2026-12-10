import { useEffect, useRef } from 'react';
import { watchCloudChanges } from './api';

const CHECK_INTERVAL = 60 * 60 * 1000;
const SYNC_DELAY = 450;
const MAX_RETRY_DELAY = 60_000;

export type SyncOutcome = 'done' | 'busy' | 'again' | 'retry' | 'paused';

export function useAutomaticSync(
  token: string | undefined,
  revision: number,
  sync: () => Promise<SyncOutcome>,
) {
  const scheduleRef = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    if (!token) return;
    const sessionToken = token;
    let active = true;
    let timer: number | undefined;
    let reconnect: number | undefined;
    let stream: AbortController | undefined;
    let retryDelay = 5000;
    let reconnectDelay = 3000;
    let checking = false;
    let queued = false;

    const canSync = () => active && navigator.onLine && document.visibilityState === 'visible';

    function schedule(delay = SYNC_DELAY) {
      if (!canSync()) return;
      if (checking) {
        queued = true;
        return;
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        if (!canSync()) return;
        checking = true;
        const result = await sync();
        checking = false;
        const rerun = queued;
        queued = false;
        if (result === 'paused') return;
        if (result === 'retry') {
          schedule(retryDelay);
          retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY);
          return;
        }
        retryDelay = 5000;
        if (result === 'busy') schedule(1000);
        else if (result === 'again' || rerun) schedule();
      }, delay);
    }

    function connect() {
      if (!canSync() || stream) return;
      const controller = new AbortController();
      stream = controller;
      void watchCloudChanges(sessionToken, controller, () => {
        if (stream !== controller) return;
        reconnectDelay = 3000;
        schedule();
      }).catch(() => {
        // Reconnect after losing the stream, including after its read timeout.
      }).finally(() => {
        if (stream !== controller) return;
        stream = undefined;
        if (!canSync()) return;
        reconnect = window.setTimeout(connect, reconnectDelay);
        reconnectDelay = Math.min(reconnectDelay * 2, MAX_RETRY_DELAY);
      });
    }

    function stopWaiting() {
      window.clearTimeout(timer);
      window.clearTimeout(reconnect);
      stream?.abort();
      stream = undefined;
    }

    function onAvailabilityChange() {
      if (!canSync()) {
        stopWaiting();
        return;
      }
      schedule();
      connect();
    }

    // Register a per-session trigger so local edits can share this timer and SSE connection.
    scheduleRef.current = schedule;
    onAvailabilityChange();
    const hourly = window.setInterval(() => schedule(), CHECK_INTERVAL);
    window.addEventListener('online', onAvailabilityChange);
    window.addEventListener('offline', onAvailabilityChange);
    document.addEventListener('visibilitychange', onAvailabilityChange);
    return () => {
      active = false;
      scheduleRef.current = undefined;
      stopWaiting();
      window.clearInterval(hourly);
      window.removeEventListener('online', onAvailabilityChange);
      window.removeEventListener('offline', onAvailabilityChange);
      document.removeEventListener('visibilitychange', onAvailabilityChange);
    };
  }, [sync, token]);

  useEffect(() => { scheduleRef.current?.(); }, [revision]);
}
