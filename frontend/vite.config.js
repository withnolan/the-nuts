import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // The admin chunk is big because of Amplify; it only loads on /admin.
  build: { chunkSizeWarningLimit: 700 },
});
