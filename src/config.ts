import { Capacitor } from '@capacitor/core';

const configuredBaseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '');

function defaultApiBaseUrl(): string {
  if (Capacitor.isNativePlatform()) return 'https://salary.aboutpast.cloud';
  // HTTPS 网站通过同源的 /api/ 反向代理访问后端。
  if (window.location.protocol === 'https:') return '';
  return 'http://43.136.18.145:10441';
}

export const API_BASE_URL = configuredBaseUrl || defaultApiBaseUrl();
