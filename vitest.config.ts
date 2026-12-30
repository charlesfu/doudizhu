import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@doudizhu/shared': path.resolve(__dirname, 'shared/src/index.ts'),
    },
  },
  test: {
    include: ['shared/__tests__/**/*.test.ts', 'server/__tests__/**/*.test.ts'],
    environment: 'node',
  },
});
