/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative asset paths so the build can be hosted under any URL.
  base: './',
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20000,
  },
  server: {
    port: 5173,
    // Future: proxy API calls to the Express server in /server
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
});
