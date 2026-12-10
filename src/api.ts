import { API_BASE_URL } from './config';
import type { AppData } from './types';

export class ApiError extends Error {
  constructor(
    message: string,
    public status?: number,
    public code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE_URL}${path}`;
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  let response: Response;
  let text: string;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30_000);
  try {
    response = await fetch(url, { ...options, headers, signal: controller.signal });
    text = await response.text();
  } catch (cause) {
    throw new ApiError(
      `无法连接到服务器：${cause instanceof Error ? cause.message : '请检查网络或 API 地址'}`,
      undefined,
      'NETWORK_ERROR',
    );
  } finally {
    window.clearTimeout(timeout);
  }

  let body: unknown;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { message: text || '服务器返回了非 JSON 响应' };
  }

  if (!response.ok) {
    const error = body as { message?: string; code?: string } | null;
    throw new ApiError(error?.message || `请求失败（${response.status}）`, response.status, error?.code);
  }

  return body as T;
}

export interface RegisterInput {
  username: string;
  account: string;
  password: string;
}

export interface LoginInput {
  account: string;
  password: string;
}

export interface AuthResponse {
  token: string;
  username: string;
  account: string;
}

export async function register(input: RegisterInput): Promise<AuthResponse> {
  return request<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function login(input: LoginInput): Promise<AuthResponse> {
  return request<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

type CloudSnapshot = { data: AppData | null; version?: string };
type CloudCheck = CloudSnapshot | { unchanged: true; version?: string };

export async function fetchCloudData(token: string, version?: string): Promise<CloudCheck> {
  const path = version ? `/api/data?version=${encodeURIComponent(version)}` : '/api/data';
  const result = await request<(Partial<CloudSnapshot> & { unchanged?: boolean }) | null>(path, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (version && result?.unchanged === true && result.version === version) {
    return { unchanged: true, version };
  }
  if (result?.data !== null && !isObject(result?.data)) {
    throw new ApiError('服务器未返回有效的云端数据', undefined, 'INVALID_CLOUD_RESPONSE');
  }
  return { data: result.data, version: result.version };
}

export async function syncCloudData(token: string, data: AppData): Promise<{ data: AppData; version?: string }> {
  const result = await request<{ ok?: boolean; data?: AppData; version?: string } | null>('/api/data', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ data }),
  });
  const merged = result?.data;
  if (result?.ok !== true || !merged || !isObject(merged.settings)
    || !Array.isArray(merged.expenses) || !Array.isArray(merged.incomes) || !Array.isArray(merged.exceptions)) {
    throw new ApiError('服务器未返回有效的同步结果', undefined, 'INVALID_CLOUD_RESPONSE');
  }
  return { data: merged, version: result.version };
}

export async function watchCloudChanges(token: string, controller: AbortController, onChange: () => void) {
  let timeout = window.setTimeout(() => controller.abort(), 45_000);
  try {
    const response = await fetch(`${API_BASE_URL}/api/data/events`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok || !response.headers.get('Content-Type')?.startsWith('text/event-stream') || !response.body) return;

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) return;
      window.clearTimeout(timeout);
      timeout = window.setTimeout(() => controller.abort(), 45_000);
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split('\n\n');
      buffer = events.pop() ?? '';
      for (const event of events) {
        if (/^event: (ready|changed)\n/.test(event)) onChange();
      }
    }
  } finally {
    window.clearTimeout(timeout);
    controller.abort();
  }
}
