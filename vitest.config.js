import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.js'],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: ['src/server.js'],
      reporter: ['text-summary', 'text'],
      // The build fails if coverage of the server code drops below these levels.
      thresholds: { statements: 90, branches: 85, functions: 90, lines: 92 },
    },
  },
});
