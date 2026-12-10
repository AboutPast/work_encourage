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

export async function fetchCloudData(token: string): Promise<AppData> {
  const result = await request<{ data?: AppData | null } | null>('/api/data', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (result?.data === null) {
    throw new ApiError('云端暂无数据', 404, 'NO_CLOUD_DATA');
  }
  if (!isObject(result?.data)) {
    throw new ApiError('服务器未返回有效的云端数据', undefined, 'INVALID_CLOUD_RESPONSE');
  }
  return result.data;
}

export async function syncCloudData(token: string, data: AppData): Promise<AppData> {
  const result = await request<{ ok?: boolean; data?: AppData } | null>('/api/data', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ data }),
  });
  const merged = result?.data;
  if (result?.ok !== true || !merged || !isObject(merged.settings)
    || !Array.isArray(merged.expenses) || !Array.isArray(merged.incomes) || !Array.isArray(merged.exceptions)) {
    throw new ApiError('服务器未返回有效的同步结果', undefined, 'INVALID_CLOUD_RESPONSE');
  }
  return merged;
}
