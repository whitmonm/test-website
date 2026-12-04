import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    // Windows folders mounted into Docker don't emit file events, so poll.
    watch: { usePolling: true, interval: 500 },
  },
  // three.js is a single large library; it is split out and loaded lazily.
  build: { chunkSizeWarningLimit: 800 },
});
