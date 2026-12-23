import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    exclude: [...configDefaults.exclude, '**/.pilot/**'],
    globals: true,
    // setup 中的空闲回调由成对的 setTimeout / clearTimeout 模拟。
    fakeTimers: { toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] },
    setupFiles: ['./src/__tests__/setup.ts'],
    restoreMocks: true,
  },
});
