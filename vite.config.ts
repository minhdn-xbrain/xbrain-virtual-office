import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { BUILD_PROVENANCE_FILE, cleanBuildRevision } from './scripts/build/build-provenance.ts';

export default defineConfig(({ mode }) => {
  const isCloudflare = mode === 'cloudflare';

  return {
    define: isCloudflare
      ? {
          'import.meta.env.VITE_RUNTIME_MODE': JSON.stringify('cloudflare'),
        }
      : {},
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'build-provenance',
        apply: 'build',
        buildStart() {
          this.emitFile({
            type: 'asset',
            fileName: BUILD_PROVENANCE_FILE,
            source: JSON.stringify({
              runtime: isCloudflare ? 'cloudflare' : 'local',
              revision: cleanBuildRevision() ?? null,
            }),
          });
        },
      },
      // Keep URLs such as /src/assets/images/... (e.g. generate_image output)
      // available in both production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        writeBundle({ dir }): void {
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          if (dir && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, path.resolve(dir, 'src/assets'), { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      outDir: isCloudflare ? 'dist' : 'dist-local',
      chunkSizeWarningLimit: 900,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-three',
                test: /node_modules[\\/]three[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-react-three',
                test: /node_modules[\\/]@react-three[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-react',
                test: /node_modules[\\/](react|react-dom|scheduler|zustand|lucide-react)[\\/]/,
                priority: 15,
              },
            ],
          },
        },
      },
    },
    server: {
      // Allow AI Studio preview proxy hostnames (e.g. *.run.app) in Vite 8.
      allowedHosts: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      allowedHosts: true,
    },
  };
});
