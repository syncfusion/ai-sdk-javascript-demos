# Syncfusion AI SDK Sample Browser (JavaScript)

A catalog page lists six samples; each opens in a page with the tabs Demo, Code, API and Settings. Every sample runs against a live AI provider connected from the header; there are no scripted or simulated models.

| Route | Sample |
|---|---|
| `#/` | Catalog |
| `#/ai-workflow` | All functionalities |
| `#/generation` | Generation and streaming |
| `#/tools-approval` | Tool calling, authorization, and approval |
| `#/models-fallback` | Providers, model switching, and fallback |
| `#/structured-output` | Structured output |
| `#/diagnostics` | Observability and evaluation |

The app is plain ES modules (no TypeScript, no framework) bundled by Vite. `server/ai-proxy.js` is the Vite plugin that serves
the same-origin `/api/ai` proxy (`/api/ai`, `/api/ai/connection`, `/api/ai/connect`, `/api/ai/disconnect`); provider keys stay on
the server and never reach the browser.

The five AI SDK packages (`@syncfusion/ai-contract`, `ai-core`, `ai-diagnostics`, `ai-governance`, `ai-providers`) come from the npm registry: `npm install` then `npm run dev`. To use a built local `ai-sdk-typescript` checkout instead, set `SDK_ROOT` to its `packages` folder (for example `SDK_ROOT=../../../ai-sdk-typescript/packages npm run dev`).

## Commands

```bash
npm install     # install dependencies
npm run dev     # development server with the /api/ai proxy
npm run build   # production build to dist/
npm run preview # serve the build with the proxy
```

Provider keys come from the server environment or a local, git-ignored `.env` (see `.env.example`).

## Online demo build

The hosted demo does not let visitors bring a key. `AI_API_BASE=https://<ej2-ai-service host> npm run build:online` builds the app against the hosted ej2-ai-service: it calls `/api/ai` cross-origin, always names the server provider, sends the same canvas-fingerprint `visitorId` as the EJ2 AI AssistView demos (so one visitor has one daily token allowance across the demos) and hides the connect dialog. The service charges each run to that visitor's daily token budget. The service reuses its own `apiKey` / `model` with `@syncfusion/ai-providers`, so this repo ships no backend code.
