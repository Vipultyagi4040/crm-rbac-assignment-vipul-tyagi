import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: { NODE_ENV: 'test' },
    // All test files share one Postgres database, so run them one after another.
    fileParallelism: false,
    testTimeout: 15000,
    hookTimeout: 30000,
  },
});
