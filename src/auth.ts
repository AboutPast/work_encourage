export const AUTH_KEY = 'work-encourager-auth-v1';

export interface AuthInfo {
  token: string;
  username: string;
  account: string;
}

export function saveAuth(info: AuthInfo) {
  try {
    localStorage.setItem(AUTH_KEY, JSON.stringify(info));
  } catch {
    // ignore
  }
}

export function loadAuth(): AuthInfo | null {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthInfo>;
    if (parsed.token && parsed.username && parsed.account) {
      return parsed as AuthInfo;
    }
  } catch {
    clearAuth();
  }
  return null;
}

export function clearAuth() {
  try {
    localStorage.removeItem(AUTH_KEY);
  } catch {
    // ignore
  }
}
