import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'],
  },
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
  },
  preview: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          const normalized = id.replace(/\\/g, '/');
          if (
            normalized.includes('/node_modules/pdf-lib/') ||
            normalized.includes('/node_modules/pdfjs-dist/') ||
            normalized.includes('/node_modules/@pdf-lib/')
          ) {
            return 'pdf';
          }
          if (
            normalized.includes('/node_modules/js-yaml/') ||
            normalized.includes('/node_modules/papaparse/') ||
            normalized.includes('/node_modules/fast-xml-parser/') ||
            normalized.includes('/node_modules/marked/') ||
            normalized.includes('/node_modules/turndown/')
          ) {
            return 'data';
          }
          if (normalized.includes('/node_modules/@ffmpeg/')) {
            return 'ffmpeg';
          }
          if (
            normalized.includes('/node_modules/react/') ||
            normalized.includes('/node_modules/react-dom/') ||
            normalized.includes('/node_modules/scheduler/') ||
            normalized.includes('/node_modules/lucide-react/')
          ) {
            return 'ui';
          }
          return undefined;
        },
      },
    },
  },
});
