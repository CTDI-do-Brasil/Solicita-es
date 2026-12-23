import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

function createBuildVersionInfo() {
  const builtAt = new Date().toISOString();
  const buildId =
    process.env.APP_BUILD_ID ||
    `${builtAt.replace(/[-:.TZ]/g, '').slice(0, 14)}-${crypto.randomBytes(4).toString('hex')}`;
  return {buildId, builtAt};
}

function versionManifestPlugin(versionInfo: {buildId: string; builtAt: string}): Plugin {
  return {
    name: 'nexus-version-manifest',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify(versionInfo, null, 2),
      });
    },
  };
}

export default defineConfig(() => {
  const versionInfo = createBuildVersionInfo();

  return {
    plugins: [react(), tailwindcss(), versionManifestPlugin(versionInfo)],
    define: {
      __APP_BUILD_ID__: JSON.stringify(versionInfo.buildId),
    },
    resolve: {
      preserveSymlinks: true,
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      proxy: {
        '/api': {
          target: 'http://localhost:3001',
          changeOrigin: true,
        },
      },
    },
  };
});
