import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { normalizeAppData } from './storage';
import type { AppData } from './types';

export const BACKUP_FORMAT = 'work-encourager-backup';
export const BACKUP_VERSION = 1;

interface DataBackup {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  data: AppData;
}

export function createDataBackup(data: AppData): string {
  const backup: DataBackup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: normalizeAppData(data),
  };
  return JSON.stringify(backup, null, 2);
}

export function parseDataBackup(text: string): AppData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('备份内容不是有效的 JSON，请检查内容后重试。');
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('备份内容不正确，未找到应用数据。');
  }

  const container = parsed as Record<string, unknown>;
  let candidate: unknown = parsed;
  if ('format' in container || 'data' in container) {
    if (container.format !== BACKUP_FORMAT) {
      throw new Error('这不是“上班鼓励器”的备份内容。');
    }
    if (container.version !== BACKUP_VERSION) {
      throw new Error('备份版本不受支持，请先升级应用后再导入。');
    }
    candidate = container.data;
  }

  if (candidate === null || typeof candidate !== 'object' || Array.isArray(candidate)) {
    throw new Error('备份中没有可读取的应用数据。');
  }
  const data = candidate as Record<string, unknown>;
  const hasKnownData = ['settings', 'exceptions', 'expenses', 'incomes', 'goals']
    .some((key) => key in data);
  if (!hasKnownData) throw new Error('备份中没有可识别的设置、排班或收支数据。');

  return normalizeAppData(candidate);
}

export async function downloadDataBackup(data: AppData): Promise<string> {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const filename = `上班鼓励器备份-${date}.json`;
  const contents = createDataBackup(data);

  if (Capacitor.isNativePlatform()) {
    const saved = await Filesystem.writeFile({
      path: filename,
      data: contents,
      directory: Directory.Cache,
      recursive: true,
    });
    await Share.share({
      title: '上班鼓励器数据备份',
      text: '可将此 JSON 文件发送到其他设备后导入。',
      url: saved.uri,
      dialogTitle: '保存或发送备份文件',
    });
    return filename;
  }

  const blob = new Blob([contents], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
