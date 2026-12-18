import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    globals: true,
    setupFiles: ['tests/setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/main/**/*.ts', 'src/renderer/src/**/*.{ts,tsx}'],
      exclude: [
        'src/main/index.ts',
        'src/main/ipc.ts',
        'src/renderer/src/main.tsx',
        'src/renderer/src/i18n.ts',
        'src/renderer/src/icons.tsx',
        '**/*.d.ts'
      ],
      reporter: ['text', 'html'],
      reportsDirectory: 'coverage'
    }
  }
})
