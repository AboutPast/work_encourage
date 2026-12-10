/**
 * 生成应用记录 ID。
 *
 * randomUUID 只在 HTTPS 或 localhost 等安全上下文中可用；
 * 公网 HTTP 页面使用 getRandomValues 作为兼容方案。
 */
export function createId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }

  const values = new Uint32Array(4);
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(values);
  } else {
    for (let index = 0; index < values.length; index += 1) {
      values[index] = Math.floor(Math.random() * 0x100000000);
    }
  }

  return Array.from(values, (value) => value.toString(16).padStart(8, '0')).join('-');
}
