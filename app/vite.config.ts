import path from 'node:path';
import {defineConfig, type Plugin} from 'vite';
import react from '@vitejs/plugin-react';

const appRoot = __dirname;
const webRoot = path.resolve(appRoot, 'web');
const shims = path.resolve(webRoot, 'shims');

/**
 * Metro lets app code call `require('./image.png')`. Browsers cannot resolve
 * that, so rewrite asset requires into ESM imports + `{uri}` sources which
 * `react-native-web` understands.
 */
function reactNativeAssetRequire(): Plugin {
  const assetRe =
    /require\(\s*(['"])([^'"]+\.(?:png|jpe?g|gif|webp|svg|bmp))\1\s*\)/g;

  return {
    name: 'rn-asset-require',
    enforce: 'pre',
    transform(code, id) {
      if (id.includes('node_modules') || !/\.(tsx?|jsx?)$/.test(id)) {
        return null;
      }
      if (!code.includes('require(')) {
        return null;
      }

      const imports: string[] = [];
      let index = 0;
      const replaced = code.replace(assetRe, (_match, quote, specifier) => {
        const local = `__rnWebAsset_${index++}`;
        imports.push(`import ${local} from ${quote}${specifier}${quote};`);
        return `{uri: ${local}}`;
      });

      if (imports.length === 0) {
        return null;
      }

      return {
        code: `${imports.join('\n')}\n${replaced}`,
        map: null,
      };
    },
  };
}

export default defineConfig({
  root: webRoot,
  plugins: [reactNativeAssetRequire(), react()],
  define: {
    global: 'globalThis',
    __DEV__: 'true',
  },
  resolve: {
    extensions: [
      '.web.tsx',
      '.web.ts',
      '.web.jsx',
      '.web.js',
      '.tsx',
      '.ts',
      '.jsx',
      '.js',
      '.json',
    ],
    dedupe: ['react', 'react-dom', 'react-native-web'],
    alias: [
      {
        find: /^react-native$/,
        replacement: path.resolve(shims, 'react-native.tsx'),
      },
      {find: /^realm$/, replacement: path.resolve(shims, 'realm.ts')},
      {
        find: /^react-native-tts$/,
        replacement: path.resolve(shims, 'react-native-tts.ts'),
      },
      {
        find: /^react-native-fs$/,
        replacement: path.resolve(shims, 'react-native-fs.ts'),
      },
      {
        find: /^react-native-encrypted-storage$/,
        replacement: path.resolve(shims, 'react-native-encrypted-storage.ts'),
      },
      {
        find: /^@react-native-community\/netinfo$/,
        replacement: path.resolve(shims, 'netinfo.ts'),
      },
      {
        find: /^@react-native-async-storage\/async-storage$/,
        replacement: path.resolve(shims, 'async-storage.ts'),
      },
      {
        find: /^react-native-document-picker$/,
        replacement: path.resolve(shims, 'document-picker.ts'),
      },
      {
        find: /^react-native-image-picker$/,
        replacement: path.resolve(shims, 'image-picker.ts'),
      },
    ],
  },
  optimizeDeps: {
    // Prefer the `.web.js` implementations shipped by these packages. Esbuild
    // (used by Vite's dependency pre-bundler) does not read Vite's
    // resolve.extensions, so mirror the web-first order here. Without this the
    // pre-bundler pulls React Native's Flow sources and fails to parse them.
    esbuildOptions: {
      resolveExtensions: [
        '.web.tsx',
        '.web.ts',
        '.web.jsx',
        '.web.js',
        '.tsx',
        '.ts',
        '.jsx',
        '.js',
        '.json',
      ],
    },
  },
  server: {
    port: 5173,
    strictPort: false,
    open: true,
    host: true,
  },
  build: {
    outDir: path.resolve(webRoot, 'dist'),
    emptyOutDir: true,
    sourcemap: true,
  },
});
