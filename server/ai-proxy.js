import { pathToFileURL } from 'node:url';
const env = (name) => (process.env[name] ? process.env[name] : undefined);
const PROVIDER_CLASS = {
  azure: 'AzureOpenAIProvider',
  openai: 'OpenAIProvider',
  anthropic: 'AnthropicProvider',
  gemini: 'GeminiProvider',
  bedrock: 'BedrockProvider',
  ollama: 'OllamaProvider'
};
/** Builds the provider class a descriptor names. `name` is the application's key for the instance. */
function createProvider(mod, name, descriptor) {
  const { kind, ...options } = descriptor;
  const Provider = mod[PROVIDER_CLASS[kind]];
  if (!Provider) throw new Error(`Unknown provider kind '${String(kind)}'.`);
  return new Provider({ name, ...options });
}
/** An Azure AI Foundry resource serves the Anthropic API under /anthropic; the SDK adds /v1/messages. */
function anthropicEndpoint(raw) {
  if (!raw) return undefined;
  const u = new URL(raw);
  return u.hostname.endsWith('.services.ai.azure.com') && u.pathname.replace(/\/+$/, '') === '' ? `${u.origin}/anthropic` : raw;
}

/** The SDK adds /models/{model}:generateContent, so a base that already ends in /models is trimmed back to /v1beta. */
function geminiEndpoint(raw) {
  return raw ? raw.replace(/\/+$/, '').replace(/\/models$/i, '') : undefined;
}

/** Providers whose credentials are present in the environment. */
function providerEntries() {
  const out = [];
  if (env('AZURE_OPENAI_API_KEY') && env('AZURE_OPENAI_ENDPOINT')) {
    const model = env('AZURE_OPENAI_DEPLOYMENT') ?? 'gpt-4o';
    out.push({
      info: { id: 'azure-openai', name: model, description: 'Azure OpenAI' },
      descriptor: {
        kind: 'azure',
        endpoint: env('AZURE_OPENAI_ENDPOINT'),
        apiKey: env('AZURE_OPENAI_API_KEY'),
        deploymentName: model,
        modelId: model
      }
    });
  }
  if (env('OPENAI_API_KEY')) {
    const model = env('OPENAI_MODEL') ?? 'gpt-4.1';
    out.push({
      info: { id: 'openai', name: model, description: 'OpenAI' },
      descriptor: { kind: 'openai', apiKey: env('OPENAI_API_KEY'), modelId: model }
    });
  }
  if (env('ANTHROPIC_API_KEY')) {
    const model = env('ANTHROPIC_MODEL') ?? 'claude-sonnet-5-5';
    out.push({
      info: { id: 'anthropic', name: model, description: 'Anthropic' },
      descriptor: { kind: 'anthropic', apiKey: env('ANTHROPIC_API_KEY'), modelId: model, endpoint: anthropicEndpoint(env('ANTHROPIC_ENDPOINT')) }
    });
  }
  if (env('GEMINI_API_KEY')) {
    const model = env('GEMINI_MODEL') ?? 'gemini-3.8-flash';
    out.push({
      info: { id: 'gemini', name: model, description: 'Google Gemini' },
      descriptor: { kind: 'gemini', apiKey: env('GEMINI_API_KEY'), modelId: model, endpoint: geminiEndpoint(env('GEMINI_ENDPOINT')) }
    });
  }
  if (env('BEDROCK_ACCESS_KEY_ID') && env('BEDROCK_SECRET_ACCESS_KEY')) {
    const model = env('BEDROCK_MODEL') ?? 'us.anthropic.claude-sonnet-4-6';
    out.push({
      info: { id: 'bedrock', name: model, description: 'Amazon Bedrock' },
      descriptor: {
        kind: 'bedrock',
        accessKeyId: env('BEDROCK_ACCESS_KEY_ID'),
        secretAccessKey: env('BEDROCK_SECRET_ACCESS_KEY'),
        region: env('BEDROCK_REGION') ?? 'us-east-1',
        modelId: model
      }
    });
  }
  if (env('MISTRAL_API_KEY')) {
    // Mistral serves the OpenAI chat-completions wire format, so the SDK's `openai` kind talks to it through its endpoint.
    const model = env('MISTRAL_MODEL') ?? 'mistral-large-latest';
    out.push({
      info: { id: 'mistral', name: model, description: 'Mistral' },
      descriptor: {
        kind: 'openai',
        endpoint: 'https://api.mistral.ai/v1',
        apiKey: env('MISTRAL_API_KEY'),
        modelId: model
      }
    });
  }
  if (env('OLLAMA_ENDPOINT')) {
    const model = env('OLLAMA_MODEL') ?? 'llama3.1';
    out.push({
      info: { id: 'ollama', name: model, description: 'Ollama (local)' },
      descriptor: { kind: 'ollama', endpoint: env('OLLAMA_ENDPOINT'), modelId: model, isLocalOrOnPrem: true }
    });
  }
  return out;
}
/** The seven provider kinds the SDK samples support, and whether the server has credentials for each. Names only. */
const CATALOG = [
  { id: 'azure-openai', label: 'Azure OpenAI' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'gemini', label: 'Google Gemini' },
  { id: 'bedrock', label: 'AWS Bedrock' },
  { id: 'mistral', label: 'Mistral' },
  { id: 'ollama', label: 'Ollama' }
];
const catalog = () => {
  const configured = new Set(providerEntries().map((e) => e.info.id));
  return CATALOG.map((c) => ({ ...c, configured: configured.has(c.id) }));
};
const readBody = (req) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 4_000_000) {
        reject(new Error('Request too large.'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
const sendJson = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(body));
};
/** Same-origin only: a cross-site page must not be able to spend the server's provider credentials. */
const sameOrigin = (req) => {
  const origin = req.headers.origin;
  return !origin || new URL(origin).host === req.headers.host;
};
const PROVIDER_KINDS = ['azure', 'openai', 'anthropic', 'gemini', 'bedrock'];
const KIND_LABEL = {
  azure: 'Azure OpenAI',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Google Gemini',
  bedrock: 'AWS Bedrock'
};
/** The dialog entry a server-configured provider belongs to. Mistral and Ollama have none. */
const SERVER_KIND = {
  'azure-openai': 'azure',
  openai: 'openai',
  anthropic: 'anthropic',
  gemini: 'gemini',
  bedrock: 'bedrock'
};
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
/** https only (plain http only to this machine), and no private-range literals: the server fetches this URL. shortcut: DNS names that resolve to private IPs are not checked, add a resolver check before hosting this beyond a dev machine. */
function endpointError(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    return 'Enter a full URL such as https://your-resource.openai.azure.com.';
  }
  const local = LOCAL_HOSTS.has(u.hostname);
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) return 'Endpoint must start with https://.';
  if (local) return undefined;
  if (
    /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/.test(u.hostname) ||
    /^\[(fc|fd|fe80|::)/i.test(u.hostname) ||
    u.hostname.endsWith('.internal')
  )
    return 'Private network addresses are not allowed.';
  return undefined;
}
const AZURE_API_VERSION = '2024-10-21';
const descriptorFor = (kind, body) => {
  switch (kind) {
    case 'azure':
      return {
        kind: 'azure',
        endpoint: body.endpoint,
        deploymentName: body.model,
        modelId: body.model,
        apiKey: body.apiKey,
        apiVersion: body.apiVersion || AZURE_API_VERSION
      };
    case 'bedrock':
      return {
        kind: 'bedrock',
        modelId: body.model,
        region: body.region,
        accessKeyId: body.accessKeyId,
        secretAccessKey: body.secretAccessKey
      };
    default:
      return { kind, modelId: body.model, apiKey: body.apiKey };
  }
};
/** Turns a failed test call into the field that explains it. The SDK gives each failure a code; the message may carry the HTTP status. */
export function connectErrors(error, kind) {
  const code = error.code;
  const message = error instanceof Error ? error.message : '';
  const status = /HTTP (\d{3})/.exec(message)?.[1];
  const credentialField = kind === 'bedrock' ? 'accessKeyId' : 'apiKey';
  switch (code) {
    case 'provider.unreachable':
      return [
        {
          field: kind === 'azure' ? 'endpoint' : 'banner',
          message: 'The provider is unavailable or failed TLS verification.'
        }
      ];
    case 'provider.auth_rejected':
      return [{ field: credentialField, message: `Invalid credentials${status ? ` (HTTP ${status})` : ''}.` }];
    case 'provider.rate_limited':
      return [{ field: 'banner', message: 'The provider is rate limiting this key. Try again shortly.' }];
    case 'provider.model_not_found':
      return [
        {
          field: 'model',
          message: kind === 'azure' ? 'Deployment not found. Use the deployment name.' : 'Model not found.'
        }
      ];
    default:
      return [
        {
          field: 'banner',
          message:
            kind === 'azure' && status === '404'
              ? 'Not found. Check the endpoint, deployment name and API version.'
              : 'Could not verify credentials. Check the values above.'
        }
      ];
  }
}
export function aiProxy(sdkRoot) {
  let providers;
  // The session lives in this server process only: no key is written to disk, logged or returned.
  let session = null;
  // The installed package by default; a built local checkout when SDK_ROOT is set.
  const providersModule = async () =>
    sdkRoot
      ? await import(/* @vite-ignore */ pathToFileURL(`${sdkRoot}/ai-providers/dist/index.js`).href)
      : await import('@syncfusion/ai-providers');
  const load = async () => {
    if (!providers) {
      const mod = await providersModule();
      providers = new Map(providerEntries().map((e) => [e.info.id, createProvider(mod, e.info.id, e.descriptor)]));
    }
    return providers;
  };
  const handler = async (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith('/api/ai')) return next();
    if (!sameOrigin(req)) return sendJson(res, 403, { error: 'Cross-origin requests are not allowed.' });
    if (url.pathname === '/api/ai/models' && req.method === 'GET') {
      return sendJson(
        res,
        200,
        providerEntries().map((e) => e.info)
      );
    }
    if (url.pathname === '/api/ai/providers' && req.method === 'GET') return sendJson(res, 200, catalog());
    if (url.pathname === '/api/ai/connection' && req.method === 'GET') {
      return sendJson(res, 200, session ? { connected: true, ...session.info } : { connected: false });
    }
    if (url.pathname === '/api/ai/disconnect' && req.method === 'POST') {
      session = null;
      return sendJson(res, 200, { connected: false });
    }
    if (url.pathname === '/api/ai/connect' && req.method === 'POST') {
      // The body holds a key: it is never logged, echoed or stored beyond the session provider below.
      try {
        const body = JSON.parse(await readBody(req));
        const mod = await providersModule();
        const ping = async (model) => {
          await model.complete({
            messages: [{ role: 'user', text: 'Reply with OK' }],
            maxOutputTokens: 5,
            signal: AbortSignal.timeout(15_000)
          });
        };
        if (body.serverProviderId) {
          const entry = providerEntries().find((e) => e.info.id === body.serverProviderId);
          if (!entry)
            return sendJson(res, 400, {
              errors: [{ field: 'banner', message: 'That provider is not configured on this server.' }]
            });
          const next = createProvider(mod, 'session', entry.descriptor);
          try {
            await ping(next);
          } catch {
            return sendJson(res, 400, {
              errors: [{ field: 'banner', message: 'Could not verify credentials. Check the server configuration.' }]
            });
          }
          const serverKind = SERVER_KIND[entry.info.id];
          session = {
            provider: next,
            info: {
              provider: serverKind ? KIND_LABEL[serverKind] : entry.info.description,
              ...(serverKind ? { kind: serverKind } : {}),
              model: entry.info.name,
              keyHint: ''
            }
          };
          return sendJson(res, 200, session.info);
        }
        const kind = String(body.kind ?? '');
        if (!PROVIDER_KINDS.includes(kind))
          return sendJson(res, 400, { errors: [{ field: 'banner', message: 'Choose a provider.' }] });
        const pk = kind;
        const values = {
          model: String(body.model ?? '').trim(),
          apiKey: String(body.apiKey ?? '').trim(),
          endpoint: String(body.endpoint ?? '').trim(),
          apiVersion: String(body.apiVersion ?? '').trim(),
          accessKeyId: String(body.accessKeyId ?? '').trim(),
          secretAccessKey: String(body.secretAccessKey ?? '').trim(),
          region: String(body.region ?? '').trim()
        };
        const errors = [];
        if (!values.model)
          errors.push({
            field: 'model',
            message:
              pk === 'azure' ? 'Enter the deployment name.' : pk === 'bedrock' ? 'Enter a model ID.' : 'Enter a model.'
          });
        if (pk === 'bedrock') {
          if (!values.accessKeyId) errors.push({ field: 'accessKeyId', message: 'Enter the access key ID.' });
          if (!values.secretAccessKey)
            errors.push({ field: 'secretAccessKey', message: 'Enter the secret access key.' });
          if (!/^[a-z]{2}(-[a-z]+)+-\d$/.test(values.region))
            errors.push({ field: 'region', message: 'Enter an AWS region such as us-east-1.' });
        } else if (!values.apiKey) errors.push({ field: 'apiKey', message: 'Enter an API key.' });
        if (pk === 'azure') {
          const problem = values.endpoint ? endpointError(values.endpoint) : 'Enter the endpoint URL.';
          if (problem) errors.push({ field: 'endpoint', message: problem });
          if (!values.apiVersion) errors.push({ field: 'apiVersion', message: 'Enter the API version.' });
        }
        if (errors.length) return sendJson(res, 400, { errors });
        const next = createProvider(mod, 'session', descriptorFor(pk, values));
        try {
          await ping(next);
        } catch (error) {
          return sendJson(res, 400, { errors: connectErrors(error, pk) });
        }
        session = {
          provider: next,
          info: {
            provider: KIND_LABEL[pk],
            kind: pk,
            model: values.model,
            keyHint: `••••${(pk === 'bedrock' ? values.accessKeyId : values.apiKey).slice(-4)}`
          }
        };
        return sendJson(res, 200, session.info);
      } catch (error) {
        // Never echo the request: report only that the check could not run.
        return sendJson(res, 502, {
          error:
            error instanceof Error && !/key|token|secret/i.test(error.message)
              ? error.message
              : 'The connection check could not run.'
        });
      }
    }
    if (url.pathname !== '/api/ai' || req.method !== 'POST') return sendJson(res, 404, { error: 'Not found.' });
    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) abort.abort();
    });
    try {
      const body = JSON.parse(await readBody(req));
      const isSession = body.provider === 'session';
      const known = isSession ? Boolean(session) : providerEntries().some((e) => e.info.id === body.provider);
      if (!body.provider || !known)
        return sendJson(res, 400, {
          error: isSession
            ? 'No AI provider is connected. Connect an AI provider and try again.'
            : `Unknown provider '${String(body.provider)}'.`
        });
      let model;
      try {
        const found = isSession ? session.provider : (await load()).get(body.provider);
        if (!found) throw new Error('unavailable');
        model = found;
      } catch {
        return sendJson(res, 400, { error: `Provider '${body.provider}' is not available.` });
      }
      let request = { ...(body.request ?? {}), signal: abort.signal };
      // Reasoning models (gpt-5, o-series) accept only the default temperature. Retry once without ours instead of failing the run.
      const rejectsTemperature = (error) =>
        request.temperature !== undefined &&
        /temperature/i.test(String(error instanceof Error ? error.message : error)) &&
        /unsupported|not support|deprecated/i.test(String(error instanceof Error ? error.message : error));
      const dropTemperature = () => {
        const { temperature: _dropped, ...rest } = request;
        request = rest;
      };
      if (!body.stream || !model.streamTurn) {
        try {
          return sendJson(res, 200, await model.complete(request));
        } catch (error) {
          if (!rejectsTemperature(error)) throw error;
          dropTemperature();
          return sendJson(res, 200, await model.complete(request));
        }
      }
      res.setHeader('content-type', 'application/x-ndjson');
      const write = (line) => {
        res.write(`${JSON.stringify(line)}\n`);
      };
      try {
        const handlers = {
          onText: (text) => write({ text }),
          onReasoning: (reasoning) => write({ reasoning })
        };
        let turn;
        try {
          turn = await model.streamTurn(request, handlers);
        } catch (error) {
          if (!rejectsTemperature(error)) throw error;
          dropTemperature();
          turn = await model.streamTurn(request, handlers);
        }
        write({ turn });
      } catch (error) {
        write({
          error: error instanceof Error ? error.message : String(error),
          status: error.status
        });
      }
      res.end();
    } catch (error) {
      if (!res.headersSent)
        sendJson(res, 502, {
          error: error instanceof Error ? error.message : String(error),
          status: error.status
        });
      else res.end();
    }
  };
  const mount = (server) => {
    server.middlewares.use(handler);
  };
  return { name: 'ai-proxy', configureServer: mount, configurePreviewServer: mount };
}
