import { API_BASE_URL } from './config';
import { loadAuth, clearAuth } from './auth';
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
  const auth = loadAuth();
  const url = `${API_BASE_URL}${path}`;
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  if (auth) {
    headers.set('Authorization', `Bearer ${auth.token}`);
  }

  let response: Response;
  try {
    response = await fetch(url, { ...options, headers });
  } catch (cause) {
    throw new ApiError(
      `无法连接到服务器：${cause instanceof Error ? cause.message : '请检查网络或 API 地址'}`,
      undefined,
      'NETWORK_ERROR',
    );
  }

  let body: unknown;
  const text = await response.text();
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { message: text || '服务器返回了非 JSON 响应' };
  }

  if (!response.ok) {
    const message = (body as { message?: string }).message || `请求失败（${response.status}）`;
    if (response.status === 401) {
      clearAuth();
    }
    throw new ApiError(message, response.status, (body as { code?: string }).code);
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

export async function fetchCloudData(): Promise<AppData> {
  const { data } = await request<{ data: AppData | null }>('/api/data');
  if (!data) {
    throw new ApiError('云端暂无数据', 404, 'NO_CLOUD_DATA');
  }
  return data;
}

export async function saveCloudData(data: AppData): Promise<void> {
  const result = await request<{ ok?: boolean } | null>('/api/data', {
    method: 'POST',
    body: JSON.stringify({ data }),
  });
  if (result?.ok !== true) {
    throw new ApiError('服务器未确认上传成功', undefined, 'INVALID_UPLOAD_RESPONSE');
  }
}
