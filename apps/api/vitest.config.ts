import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: { include: ['src/**/*.spec.ts'], environment: 'node' },
  esbuild: { target: 'es2023' },
});
