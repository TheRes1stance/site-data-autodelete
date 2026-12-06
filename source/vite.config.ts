import { crx } from '@crxjs/vite-plugin';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig, type UserConfig } from 'vite';
import manifestJson from './manifest.json' with { type: 'json' };
import packageJson from './package.json' with { type: 'json' };
import * as DIR from './tools/directories.js';

const dirname = import.meta.dirname || new URL('.', import.meta.url).pathname;

function createManifest() {
  return {
    ...manifestJson,
    version: packageJson.version,
  };
}

export default defineConfig(() => {
  const manifest = createManifest();

  return {
    publicDir: resolve(dirname, DIR.EXT),
    root: resolve(dirname, 'src'),
    build: {
      outDir: resolve(dirname, 'dist', 'chrome'),
      emptyOutDir: true,
      sourcemap: false,
      // Extension resources are local; disable modulePreload to prevent Chromium cross-world preload warnings.
      modulePreload: false,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react',
                test: /react|redux|fontawesome/,
              },
              {
                name: 'webextension-polyfill',
                test: /webextension-polyfill/,
              },
            ],
          },
        },
      },
    },
    plugins: [react(), crx({ manifest, browser: 'chrome' })],
    css: {
      preprocessorOptions: {
        scss: {
          silenceDeprecations: [
            'import',
            'color-functions',
            'global-builtin',
            'if-function',
          ],
        },
      },
    },
    server: {
      cors: {
        origin: [/chrome-extension:\/\//],
      },
      strictPort: true,
      port: 5173,
      ws: {
        clientPort: 5173,
      },
    },
  } satisfies UserConfig;
});
