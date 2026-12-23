import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// base './' lets the same build run on GitHub Pages, any subfolder, or a local server
export default defineConfig({ base: './', plugins: [react()], build: { target: 'es2022', chunkSizeWarningLimit: 2500, assetsInlineLimit: 0 } });
