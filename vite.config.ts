import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';

const copyUnbundledSrcAssets: Plugin = {
  name: 'copy-unbundled-src-assets',
  apply: 'build',
  closeBundle(error?: Error): void {
    if (error) {
      return;
    }
    const distDir = path.resolve(__dirname, 'dist');
    const srcAssets = path.resolve(__dirname, 'src/assets');
    const distAssets = path.resolve(distDir, 'src/assets');
    if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
      fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
    }
  },
};

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), copyUnbundledSrcAssets],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
    optimizeDeps: {
      exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/core'],
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
