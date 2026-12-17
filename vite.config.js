import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import { aiProxy } from './server/ai-proxy';
// Relative base so the built app works from any static sub-path.
const appRoot = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, appRoot, '');
  // The /api/ai proxy reads provider keys from process.env; let a local .env supply them (server side only).
  for (const [key, value] of Object.entries(env)) process.env[key] ??= value;
  // Optional: a built local ai-sdk-typescript checkout (its packages folder). Without it the installed node_modules packages are used.
  const sdk = env.SDK_ROOT ? resolve(appRoot, env.SDK_ROOT) : undefined;
  const sdkAliases = sdk
    ? [
        { find: '@syncfusion/ai-core/ui', replacement: `${sdk}/ai-core/dist/ui.js` },
        { find: '@syncfusion/ai-core/router', replacement: `${sdk}/ai-core/dist/router-api.js` },
        { find: '@syncfusion/ai-core', replacement: `${sdk}/ai-core/dist/index.js` },
        { find: '@syncfusion/ai-contract', replacement: `${sdk}/ai-contract/dist/index.js` },
        { find: '@syncfusion/ai-diagnostics', replacement: `${sdk}/ai-diagnostics/dist/index.js` },
        { find: '@syncfusion/ai-governance', replacement: `${sdk}/ai-governance/dist/index.js` }
      ]
    : [];
  return {
    root: appRoot,
    base: './',
    // The licence key is the one value of the sample's .env that reaches the browser; provider keys stay server side.
    envPrefix: ['VITE_', 'SYNCFUSION_LICENSE_'],
    server: { host: '0.0.0.0', allowedHosts: true, fs: { allow: [appRoot, resolve(appRoot, '../..'), ...(sdk ? [sdk] : [])] } },
    preview: { host: '0.0.0.0', allowedHosts: true },
    plugins: [aiProxy(sdk)],
    resolve: {
      // Order matters: the "/ui" entry must come before the package root.
      alias: [
        {
          find: /^@syncfusion\/(ej2-(?:base|buttons|notifications|splitbuttons|dropdowns|inputs|popups|navigations|lists))$/,
          replacement: resolve(appRoot, 'node_modules/@syncfusion/$1')
        },
        ...sdkAliases,
        {
          find: /^node:(fs|dns|net|path|http|https)$/,
          replacement: fileURLToPath(new URL('./src/shims/node-server-only.js', import.meta.url))
        },
        {
          find: /^node:async_hooks$/,
          replacement: fileURLToPath(new URL('./src/shims/node-async-hooks.js', import.meta.url))
        },
        { find: /^node:crypto$/, replacement: fileURLToPath(new URL('./src/shims/node-crypto.js', import.meta.url)) }
      ]
    }
  };
});
