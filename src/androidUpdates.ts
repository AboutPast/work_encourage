import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater, type BundleInfo } from '@capgo/capacitor-updater';
import publicKeyBase64 from './android-update-public-key.json';

const UPDATE_ROOT = 'https://salary.aboutpast.cloud/app-updates/android/';

interface UpdateDetails {
  nativeVersion: string;
  url: string;
  releaseNotes: string[];
}

type BundleUpdate = UpdateDetails & { kind: 'bundle'; version: string; checksum: string };
type ApkUpdate = UpdateDetails & { kind: 'apk' };
export type AndroidUpdate = BundleUpdate | ApkUpdate;

const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;
let ready: ReturnType<typeof CapacitorUpdater.notifyAppReady> | undefined;
let pendingCheck: Promise<AndroidUpdate | undefined> | undefined;

async function readManifest(path: string) {
  const response = await fetch(`${UPDATE_ROOT}${path}`, {
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(12_000),
  });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`Android update manifest returned HTTP ${response.status}`);

  const { payload, signature } = await response.json();
  if (typeof payload !== 'string' || payload.length > 512 ||
      typeof signature !== 'string' || signature.length !== 344) {
    throw new Error('Invalid Android update manifest');
  }

  const algorithm = { name: 'RSA-PSS', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('spki', Uint8Array.from(atob(publicKeyBase64), c => c.charCodeAt(0)),
    algorithm, false, ['verify']);
  const verified = await crypto.subtle.verify({ name: 'RSA-PSS', saltLength: 32 }, key,
    Uint8Array.from(atob(signature), c => c.charCodeAt(0)), new TextEncoder().encode(payload));
  if (!verified) throw new Error('Invalid Android update signature');

  const manifest: unknown = JSON.parse(payload);
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('Invalid Android update payload');
  }
  return manifest as Record<string, unknown>;
}

function readNotes(notes: unknown): string[] {
  return Array.isArray(notes)
    ? notes.filter((note): note is string => typeof note === 'string' && Boolean(note.trim()))
    : [];
}

async function findBundleUpdate(native: string, bundle: BundleInfo): Promise<BundleUpdate | undefined> {
  const manifest = await readManifest(`${native}/latest.json`);
  if (!manifest) return;
  const { nativeVersion, revision, sha256, releaseNotes } = manifest;
  if (nativeVersion !== native || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision <= 0 ||
      typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) {
    throw new Error('Invalid Android bundle update');
  }

  const version = String(revision);
  const currentRevision = bundle.id === 'builtin' ? 0 : Number(bundle.version) || 0;
  const failureKey = `work-encourager-failed-update:${native}`;
  const failed = await CapacitorUpdater.getFailedUpdate();
  if (failed) localStorage.setItem(failureKey, failed.bundle.version);
  if (revision <= currentRevision || version === localStorage.getItem(failureKey)) return;

  return {
    kind: 'bundle',
    nativeVersion,
    url: `${UPDATE_ROOT}${native}/bundle-${version}-${sha256}.zip`,
    version,
    checksum: sha256,
    releaseNotes: readNotes(releaseNotes),
  };
}

async function findApkUpdate(native: string): Promise<ApkUpdate | undefined> {
  const manifest = await readManifest('latest-apk.json');
  if (!manifest) return;
  const { nativeVersion, releaseNotes } = manifest;
  if (typeof nativeVersion !== 'string' || !VERSION_PATTERN.test(nativeVersion)) {
    throw new Error('Invalid Android APK version');
  }
  const installed = native.split('.').map(Number);
  const difference = nativeVersion.split('.').map((part, index) => Number(part) - installed[index]);
  if ((difference.find(part => part !== 0) ?? 0) <= 0) return;
  return {
    kind: 'apk',
    nativeVersion,
    url: `${UPDATE_ROOT}${nativeVersion}/work-encourager-${nativeVersion}.apk`,
    releaseNotes: readNotes(releaseNotes),
  };
}

async function findUpdate(): Promise<AndroidUpdate | undefined> {
  ready ??= CapacitorUpdater.notifyAppReady().catch(error => {
    ready = undefined;
    throw error;
  });
  await ready;
  const { native, bundle } = await CapacitorUpdater.current();
  if (!VERSION_PATTERN.test(native)) throw new Error('Invalid installed Android version');

  const [apk, hotUpdate] = await Promise.allSettled([findApkUpdate(native), findBundleUpdate(native, bundle)]);
  if (apk.status === 'fulfilled' && apk.value) return apk.value;
  if (hotUpdate.status === 'fulfilled' && hotUpdate.value) return hotUpdate.value;
  if (apk.status === 'rejected') throw apk.reason;
  if (hotUpdate.status === 'rejected') throw hotUpdate.reason;
}

export async function checkAndroidUpdate() {
  if (Capacitor.getPlatform() !== 'android') return;
  if (!Capacitor.isPluginAvailable('CapacitorUpdater')) throw new Error('Android updater unavailable');
  pendingCheck ??= findUpdate().finally(() => { pendingCheck = undefined; });
  return pendingCheck;
}

export async function readAndroidVersion() {
  if (!Capacitor.isPluginAvailable('CapacitorUpdater')) return undefined;
  const { native, bundle } = await CapacitorUpdater.current();
  if (!native) return undefined;
  if (bundle.id !== 'builtin' && /^[1-9]\d*$/.test(bundle.version)) {
    return `${native} · 热更新 ${bundle.version}`;
  }
  return native;
}

export async function applyAndroidUpdate({ url, version, checksum }: BundleUpdate) {
  const bundle = await CapacitorUpdater.download({ url, version, checksum });
  await CapacitorUpdater.set({ id: bundle.id });
}
