/**
 * Client Proxy Mode: the browser never holds a provider key. Each call goes to the same-origin `/api/ai` route, which
 * reads the credentials from the server environment and answers with a `ModelTurn` (or an NDJSON stream of it).
 */
/**
 * Online demo build (`npm run build:online`): the hosted ej2-ai-service answers `/api/ai` with its own provider key, so
 * the app calls it cross-origin, names the fixed server provider and identifies the visitor for the daily token budget.
 */
export const ONLINE_DEMO = import.meta.env.VITE_ONLINE_DEMO === 'true';
const PROXY_URL = `${ONLINE_DEMO ? (import.meta.env.VITE_AI_API_BASE ?? '') : ''}/api/ai`;
const ONLINE_PROVIDER = 'openai';
/**
 * The visitor id the EJ2 AI AssistView demos send (a SHA-256 of a fixed canvas drawing), so one visitor has one daily
 * token allowance across the online demos. A random id is the fallback when canvas is unavailable.
 */
async function canvasFingerprint() {
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 300;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context not available');
  const size = 24;
  const gap = 4;
  const startX = 30;
  const startY = 30;
  const blue = '#1A3276';
  const orange = '#F28C00';
  const map = [
    ['blue', 'blue', 'diamond'],
    ['blue', 'orange', 'blue'],
    ['blue', 'blue', 'blue']
  ];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const x = startX + col * (size + gap);
      const y = startY + row * (size + gap);
      if (map[row][col] === 'diamond') {
        const cx = x + size / 2;
        const cy = y + size / 2;
        ctx.fillStyle = orange;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 14);
        ctx.lineTo(cx + 14, cy);
        ctx.lineTo(cx, cy + 14);
        ctx.lineTo(cx - 14, cy);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = map[row][col] === 'blue' ? blue : orange;
        ctx.fillRect(x, y, size, size);
      }
    }
  }
  ctx.font = '20px Arial';
  ctx.fillStyle = blue;
  ctx.textBaseline = 'middle';
  ctx.fillText('Syncfusion', startX + 3 * (size + gap) + 20, startY + size + gap);
  ctx.globalCompositeOperation = 'multiply';
  for (const [color, cx, cy] of [['rgb(255,0,255)', 50, 200], ['rgb(0,255,255)', 100, 200], ['rgb(255,255,0)', 75, 250]]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, 50, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgb(255,0,255)';
  ctx.beginPath();
  ctx.arc(200, 200, 75, 0, Math.PI * 2, true);
  ctx.arc(200, 200, 25, 0, Math.PI * 2, true);
  ctx.fill('evenodd');
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canvas.toDataURL()));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}
let visitor;
const visitorId = () => (visitor ??= canvasFingerprint().catch(() => crypto.randomUUID()));
let lastError = '';
/** The runner reduces a model error to a failure reason; this keeps the readable text for the UI. */
export function takeModelError() {
  const message = lastError;
  lastError = '';
  return message;
}
const failure = (message, status) => Object.assign(new Error(message), status ? { status } : {});
async function readError(res) {
  let message = `The model service returned HTTP ${res.status}. Check the provider connection and try again.`;
  try {
    const body = await res.json();
    if (body.error) message = body.error;
  } catch {
    /* keep the default message */
  }
  lastError = message;
  return failure(message, res.status);
}
/** A model that streams through the proxy, so the runner can emit live `text.delta` events. */
export function liveModel(providerId, isLocalOrOnPrem = false) {
  const send = async (request, stream) => {
    const { abortSignal: signal, onChunk: _onChunk, onActivity: _onActivity, ...wire } = request;
    return fetch(PROXY_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(
        ONLINE_DEMO
          ? { provider: ONLINE_PROVIDER, visitorId: await visitorId(), stream, request: wire }
          : { provider: providerId, stream, request: wire }
      ),
      signal
    });
  };
  return {
    name: providerId,
    providerKind: 'proxy',
    modelId: providerId,
    isLocalOrOnPrem,
    async complete(request) {
      const res = await send(request, false);
      if (!res.ok) throw await readError(res);
      return await res.json();
    },
    async streamTurn(request, handlers) {
      const res = await send(request, true);
      if (!res.ok || !res.body) throw await readError(res);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let turn;
      const handle = (line) => {
        if (!line.trim()) return;
        const msg = JSON.parse(line);
        if (msg.error) {
          lastError = msg.error;
          throw failure(msg.error, msg.status);
        }
        if (msg.text) handlers.onText(msg.text);
        if (msg.reasoning) handlers.onReasoning?.(msg.reasoning);
        if (msg.turn) turn = msg.turn;
      };
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        lines.forEach(handle);
      }
      handle(buffer);
      if (!turn) throw failure('The model stream ended without a result.');
      return turn;
    }
  };
}
/** The providers the server can be configured with, each with a configured flag. The flag says whether the server holds credentials; never the credentials. */
export async function fetchProviderCatalog() {
  const res = await fetch(`${PROXY_URL}/providers`);
  if (!res.ok) throw await readError(res);
  return await res.json();
}
let connection = { connected: false };
/** False when `/api/ai` does not answer (static hosting): no provider can be connected, so no sample can run. */
let proxyReachable = true;
/** False until the first `GET /api/ai/connection` has answered, so the page does not flash a "not connected" notice. */
let connectionChecked = false;
const listeners = new Set();
const notify = () => listeners.forEach((l) => l());
export const getConnection = () => connection;
export const isProxyReachable = () => proxyReachable;
export const isConnectionChecked = () => connectionChecked;
/** Calls `listener` whenever the connection or proxy reachability changes. Returns the unsubscribe. */
export function onConnectionChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function setConnection(next) {
  connection = next;
  notify();
}
/** Reads `GET /api/ai/connection`. A failed request means there is no proxy (static hosting). */
export async function refreshConnection() {
  try {
    const res = await fetch(`${PROXY_URL}/connection`);
    if (!res.ok) throw new Error(String(res.status));
    const body = await res.json();
    proxyReachable = true;
    connection = body;
  } catch {
    proxyReachable = false;
    connection = { connected: false };
  }
  connectionChecked = true;
  notify();
}
/** The provider id the proxy resolves for the current session (`session`, or a server-configured id). */
export const liveProviderId = () => 'session';
export const PROVIDER_KINDS = [
  { kind: 'azure', label: 'Azure OpenAI' },
  { kind: 'openai', label: 'OpenAI' },
  { kind: 'anthropic', label: 'Anthropic' },
  { kind: 'gemini', label: 'Google Gemini' },
  { kind: 'bedrock', label: 'AWS Bedrock' }
];
export const DEFAULT_MODEL_OPTIONS = { temperature: 0.2, maxOutputTokens: 2048 };
export const MODEL_OPTION_LIMITS = {
  temperature: { min: 0, max: 2, step: 0.1 },
  maxOutputTokens: { min: 64, max: 16384, step: 64 }
};
const OPTIONS_KEY = 'sb-model-options';
const optionListeners = new Set();
function loadModelOptions() {
  try {
    const saved = JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? '{}');
    const { temperature, maxOutputTokens } = MODEL_OPTION_LIMITS;
    return {
      temperature:
        typeof saved.temperature === 'number' &&
        saved.temperature >= temperature.min &&
        saved.temperature <= temperature.max
          ? saved.temperature
          : DEFAULT_MODEL_OPTIONS.temperature,
      maxOutputTokens:
        typeof saved.maxOutputTokens === 'number' &&
        saved.maxOutputTokens >= maxOutputTokens.min &&
        saved.maxOutputTokens <= maxOutputTokens.max
          ? saved.maxOutputTokens
          : DEFAULT_MODEL_OPTIONS.maxOutputTokens
    };
  } catch {
    return { ...DEFAULT_MODEL_OPTIONS };
  }
}
let modelOptions = loadModelOptions();
export const getModelOptions = () => modelOptions;
/** Calls `listener` whenever the shared options change. Returns the unsubscribe. */
export function onModelOptionsChange(listener) {
  optionListeners.add(listener);
  return () => optionListeners.delete(listener);
}
export function setModelOptions(next) {
  if (next.temperature === modelOptions.temperature && next.maxOutputTokens === modelOptions.maxOutputTokens) return;
  modelOptions = { ...next };
  try {
    localStorage.setItem(OPTIONS_KEY, JSON.stringify(modelOptions));
  } catch {
    /* storage is unavailable: the values still apply for this visit */
  }
  optionListeners.forEach((l) => l());
}
/** The model every sample runs: the connected provider, reached through the proxy, with the shared options as defaults. */
export function sessionModel() {
  const model = liveModel(liveProviderId());
  const apply = (r) => ({ ...getModelOptions(), ...r });
  return {
    ...model,
    complete: (r) => model.complete(apply(r)),
    streamTurn: (r, h) => model.streamTurn(apply(r), h)
  };
}
/** Applies the options to every request a model gets. The runner does not pass them; providers read them from the request. */
export function withOptions(model, options) {
  const apply = (r) => ({ ...r, ...options() });
  return {
    ...model,
    complete: (r) => model.complete(apply(r)),
    ...(model.streamTurn ? { streamTurn: (r, h) => model.streamTurn(apply(r), h) } : {})
  };
}
export async function connectProvider(body) {
  let res;
  try {
    res = await fetch(`${PROXY_URL}/connect`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
  } catch {
    return {
      ok: false,
      errors: [
        {
          field: 'banner',
          message: 'Could not reach this app’s server. Run the sample locally with npm run dev to connect a provider.'
        }
      ]
    };
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok)
    return {
      ok: false,
      errors: json.errors?.length
        ? json.errors
        : [
            {
              field: 'banner',
              message:
                json.error ?? `The server returned HTTP ${res.status}. Check the provider connection and try again.`
            }
          ]
    };
  setConnection({
    connected: true,
    provider: json.provider,
    kind: json.kind,
    model: json.model,
    keyHint: json.keyHint
  });
  return { ok: true, state: connection };
}
export async function disconnectProvider() {
  try {
    await fetch(`${PROXY_URL}/disconnect`, { method: 'POST' });
  } catch {
    /* the server was already gone */
  }
  setConnection({ connected: false });
}
