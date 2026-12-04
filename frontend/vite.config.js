import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // The demo is served from https://withnolan.github.io/the-nuts/
  base: mode === 'demo' ? '/the-nuts/' : '/',
  // The admin chunk is big because of Amplify; it only loads on /admin.
  build: { chunkSizeWarningLimit: 700 },
}));
