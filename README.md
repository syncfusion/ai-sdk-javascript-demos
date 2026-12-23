# Syncfusion AI SDK JavaScript Demos

A browser app with six interactive samples for the Syncfusion AI SDK. Each sample opens in a page with the tabs Demo, Code, API and Settings, and runs against a live AI provider that you connect from the header.

| Route | Sample |
|---|---|
| `#/` | Catalog |
| `#/ai-workflow` | All functionalities |
| `#/generation` | Generation and streaming |
| `#/tools-approval` | Tool calling, authorization, and approval |
| `#/models-fallback` | Providers, model switching, and fallback |
| `#/structured-output` | Structured output |
| `#/diagnostics` | Observability and evaluation |

> **Note:** The `@syncfusion/ai-*` packages (`ai-contract`, `ai-core`, `ai-diagnostics`, `ai-governance`, `ai-providers`) are part of an upcoming public release. `npm install` works once they are published to npm; until then it fails with a 404.

## Prerequisites

- Node.js 20 or later
- An API key for an AI provider (Azure OpenAI, OpenAI, Anthropic, Gemini, Bedrock, Mistral or Ollama)
- Optional: a [Syncfusion license key](https://www.syncfusion.com/account/manage-trials/downloads) to remove the trial banner

## Run the samples

```bash
npm install
npm run dev
```

Open the address that Vite prints, then connect your AI provider from the header.

To prepare provider keys on the server instead, copy `.env.example` to `.env.local` and fill in the values. Provider keys stay on the server and are never sent to the browser.

## Other commands

```bash
npm run build     # production build to dist/
npm run preview   # serve the production build
```

The app is plain ES modules bundled by Vite. `server/ai-proxy.js` is a Vite plugin that serves the same-origin `/api/ai` proxy, so `npm run preview` is needed to try a production build; opening `dist/index.html` directly does not work.

## License

`npm run dev` and `npm run build` run the Gulp `hide-license` task (copied from `ej-showcase-helper`) to hide the Syncfusion license banner, and `build` also runs `hide-js-license` on `dist/index.html`.

The samples require a valid Syncfusion license. See the [Syncfusion license](https://www.syncfusion.com/sales/products) for details.
