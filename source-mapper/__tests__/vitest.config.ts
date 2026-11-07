import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['__tests__/*.browser.ts'], testTimeout: 30000 } });
