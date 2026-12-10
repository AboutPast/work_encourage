import { afterEach, expect, it, vi } from 'vitest';
import { createId } from './id';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('uses native randomUUID when available', () => {
  vi.stubGlobal('crypto', { randomUUID: () => 'native-uuid' });
  expect(createId()).toBe('native-uuid');
});

it('falls back to getRandomValues on insecure HTTP pages', () => {
  vi.stubGlobal('crypto', {
    getRandomValues: (values: Uint32Array) => {
      values.set([1, 2, 3, 4]);
      return values;
    },
  });
  expect(createId()).toBe('00000001-00000002-00000003-00000004');
});

it('still creates distinct IDs when Web Crypto is unavailable', () => {
  vi.stubGlobal('crypto', undefined);
  const first = createId();
  const second = createId();
  expect(first).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{8}){3}$/);
  expect(second).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{8}){3}$/);
  expect(first).not.toBe(second);
});
