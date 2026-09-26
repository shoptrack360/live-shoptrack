import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'dom',
          include: ['**/__tests__/**/*.{test,spec}.{ts,tsx}'],
          environment: 'jsdom',
        },
      },
      {
        extends: true,
        test: {
          name: 'node',
          exclude: ['**/node_modules/**', '**/__tests__/**'],
          environment: 'node',
        },
      },
    ],
  },
})
