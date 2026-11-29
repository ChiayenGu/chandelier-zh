import { defineConfig } from 'vitest/config';

// CHANDELIER_TEST_SLOW=<factor> stretches time limits on slow machines (an emulated x64 VM starts PowerShell in ~50 s).
// 15 s a test: scene analyze with shape models (2026-11-29) runs ~2× longer; several scene tests analyze more than once.
const slow = Number(process.env.CHANDELIER_TEST_SLOW) || 1;
export default defineConfig({ test: { include: ['test/unit/**/*.test.ts'], testTimeout: 15_000 * slow, hookTimeout: 10_000 * slow } });
