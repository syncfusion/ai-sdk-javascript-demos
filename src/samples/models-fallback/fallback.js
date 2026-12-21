import { statusTool } from '../shared/status-tool';
import { SfRunner } from '@syncfusion/ai-core';
import { RouteInProcessEngine } from '@syncfusion/ai-core/router';
import { PROVIDER_KINDS, liveModel, withOptions } from '../../sdk/model-mode';
/** The request every test sends. It is fixed text, not a chat box. Plain words, so anyone can judge the answer. */
export const PROMPT = 'Draft a polite reply to a customer whose order arrived late, and offer a refund or a replacement.';
/** Attempts per model call, the first included. 1 means no retry. Bounded: there is no unbounded retry. */
export const RETRY = { maxAttempts: 1, initialDelayMs: 450, maxDelayMs: 2000, jitter: 'none' };
/** The longest one model call may take before the runner treats it as failed. */
export const SWITCH_THRESHOLD_MS = 15000;
/** `tag` follows a simulated provider's name in the primary select, for example `OpenAI (503)`. */
export const failureScenarios = [
  { mode: 'fail503', label: '503 (primary returns 503, simulated)', tag: '503' },
  { mode: 'fail429', label: '429 (primary is throttled, simulated)', tag: '429' },
  { mode: 'recover429', label: '429 then success (429 until the last attempt, simulated)', tag: '429, then recovers' },
  { mode: 'slow', label: 'Slow primary (exceeds the switch threshold, simulated)', tag: 'slow response' },
  { mode: 'midstream', label: 'Fails after partial text (no failover, simulated)', tag: 'fails after text' },
  { mode: 'toolStarted', label: 'Fails after a tool call (no failover, simulated)', tag: 'fails after a tool call' },
  {
    mode: 'localCloud',
    label: 'Local primary fails; cloud fallback needs permission (simulated)',
    tag: '503, local'
  }
];
/** What follows a simulated primary's name for the chosen failure. A simulated fallback always shows `503`. */
export const scenarioTag = (mode) => failureScenarios.find((s) => s.mode === mode)?.tag ?? '503';
export const FALLBACK_TAG = '503';
/** Why the SDK did not fail over, shown instead of an answer for the two stop conditions. */
export const STOP_EXPLANATION = {
  text: 'Visible text had already started, so fallback was not allowed. Switching models now would repeat text the user has already seen.',
  tool: 'A tool call had already started, so fallback was not allowed. Switching models now would repeat tool work.'
};
/** `Azure OpenAI · my-deployment` for the connected provider; just the provider's name for a simulated one. */
export const choiceName = (c) =>
  c.simulate || !c.modelId ? c.providerLabel : `${c.providerLabel} \u00b7 ${c.modelId}`;
export const choiceLabel = (c, tag) => (c.simulate ? `${choiceName(c)} (${tag})` : choiceName(c));
/** The id of the connected provider's entry. */
export const CONNECTED_ID = 'session';
/**
 * The entries both selects list: the connected provider first, then every other provider of the connection dialog as a
 * simulated 503. Empty until a provider is connected.
 */
export function modelChoices(connection) {
  if (!connection.connected || !connection.provider) return [];
  const connected = {
    id: CONNECTED_ID,
    baseId: CONNECTED_ID,
    providerLabel: connection.provider,
    modelId: connection.model ?? 'model',
    liveProviderId: CONNECTED_ID,
    simulate: false
  };
  const others = PROVIDER_KINDS.filter((k) => k.kind !== connection.kind).map((k) => ({
    id: `${k.kind}#503`,
    baseId: k.kind,
    providerLabel: k.label,
    modelId: '503',
    simulate: true
  }));
  return [connected, ...others];
}
/** The default primary: the first simulated provider. The default fallback is the connected provider. */
export const defaultPrimary = (all) => all.find((c) => c.simulate) ?? all[0];
export const defaultFallback = (all) => all.find((c) => !c.simulate) ?? all[0];
/** Shown in the selects when no provider is connected. */
export const NO_FALLBACK_TEXT = 'Connect a provider';
export const STATUS_TOOL = 'check_service_status';
const simulatedStatus = (mode) => (mode === 'fail429' || mode === 'recover429' ? 429 : 503);
/**
 * Wraps the primary so the chosen scenario makes it fail. Only the primary is wrapped.
 * `maxAttempts` lets "429 then success" recover on the last attempt.
 */
export function failingPrimary(inner, mode, state, maxAttempts, thresholdMs) {
  const fail = () => {
    const status = simulatedStatus(mode());
    throw Object.assign(
      new Error(`HTTP ${status} ${status === 429 ? 'Too Many Requests' : 'Service Unavailable'} (simulated)`),
      { statusCode: status }
    );
  };
  const broken = () => {
    const m = mode();
    if (m === 'recover429') return state.primaryCalls < maxAttempts;
    return m === 'fail503' || m === 'fail429' || m === 'localCloud';
  };
  const toolRequest = (request) =>
    mode() === 'toolStarted' && !request.messages?.some((m) => m.role === 'tool')
      ? { text: '', toolCalls: [{ id: 'status-1', name: STATUS_TOOL, input: { service: 'edge-proxy' } }] }
      : undefined;
  return {
    name: inner.name,
    providerKind: inner.providerKind,
    modelId: inner.modelId,
    isLocalOrOnPrem: inner.isLocalOrOnPrem,
    async complete(request) {
      state.primaryCalls += 1;
      const first = toolRequest(request);
      if (first) return first;
      if (broken() || mode() === 'toolStarted' || mode() === 'midstream') fail();
      return inner.complete(request);
    },
    async streamTurn(request, handlers) {
      state.primaryCalls += 1;
      const first = toolRequest(request);
      if (first) return first;
      if (mode() === 'toolStarted') fail(); // the tool already ran: this call fails after it
      if (broken()) fail(); // before any chunk, so the runner may retry and fail over
      if (mode() === 'midstream') {
        handlers.onText('Cloud computing means ');
        request.onChunk?.('text');
        fail(); // after visible text: the runner must not fail over
      }
      if (mode() === 'slow') {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(resolve, thresholdMs + 500);
          request.abortSignal?.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              reject(new Error('aborted'));
            },
            { once: true }
          );
        });
      }
      return inner.streamTurn ? inner.streamTurn(request, handlers) : inner.complete(request);
    }
  };
}
/** Wraps a fallback so it refuses to run once text or a tool call has started (stop conditions A and B). */
export function guardedFallback(inner, state) {
  const refuse = () => {
    throw new Error('Fallback blocked by a stop condition.');
  };
  return {
    name: inner.name,
    providerKind: inner.providerKind,
    modelId: inner.modelId,
    isLocalOrOnPrem: inner.isLocalOrOnPrem,
    async complete(request) {
      if (state.stop) refuse();
      return inner.complete(request);
    },
    async streamTurn(request, handlers) {
      if (state.stop) refuse();
      return inner.streamTurn ? inner.streamTurn(request, handlers) : inner.complete(request);
    }
  };
}
/** A provider that is not connected: every call fails with 503, so the router moves past it. */
export function unavailableProvider(inner) {
  const fail = () => {
    throw Object.assign(new Error('HTTP 503 Service Unavailable (simulated)'), { statusCode: 503 });
  };
  return {
    name: inner.name,
    providerKind: inner.providerKind,
    modelId: inner.modelId,
    isLocalOrOnPrem: inner.isLocalOrOnPrem,
    complete: async () => fail(),
    streamTurn: async () => fail()
  };
}
/** Chain of two, `[primary, fallback]`; a router over them; a runner that retries, then fails over. */
export function createFallbackRuntime(config) {
  const local = config.mode === 'localCloud' && config.primary.simulate;
  const entries = local || !config.fallback ? [config.primary] : [config.primary, config.fallback];
  const chain = entries.map((c, i) => ({
    providerId: c.baseId,
    modelId: c.modelId,
    providerKind: 'proxy',
    isLocalOrOnPrem: local && i === 0
  }));
  const state = { primaryCalls: 0 };
  const options = () => ({ temperature: config.temperature, maxOutputTokens: config.maxOutputTokens });
  const adapters = new Map(
    entries.map((c, i) => {
      // A simulated provider has no credentials of its own: the connected provider stands behind it where a call must succeed.
      const live = liveModel(c.liveProviderId ?? CONNECTED_ID, chain[i].isLocalOrOnPrem === true);
      const model = withOptions({ ...live, name: c.baseId, modelId: c.modelId }, options);
      let adapter;
      if (i === 0)
        adapter = c.simulate
          ? failingPrimary(model, () => config.mode, state, config.maxAttempts, config.thresholdMs)
          : model;
      else adapter = guardedFallback(c.simulate ? unavailableProvider(model) : model, state);
      return [c.baseId, adapter];
    })
  );
  const runner = new SfRunner({
    router: new RouteInProcessEngine({ providers: chain }),
    providers: [...adapters.values()],
    tools: [statusTool(STATUS_TOOL)],
    retry: {
      maxAttempts: config.maxAttempts,
      initialDelayMs: config.backoffMs,
      maxDelayMs: Math.max(RETRY.maxDelayMs, config.backoffMs),
      jitter: RETRY.jitter
    },
    modelCallTimeoutMs: config.thresholdMs,
    instructions: 'You are a helpful assistant. Answer in two short sentences, in plain words.',
    isSpanTimingEnabled: true
  });
  return { runner, chain, state };
}
const isModel = (s) => s.kind === 'model' && s.attributes?.['sf.ai.purpose'] !== 'follow_up_suggestions';
const spanEnd = (s) => (s.startMs ?? 0) + (s.durationMs ?? 0);
/** The failure class the SDK recorded, as a sentence a person understands. `ms` is how long the call ran, when the record says. */
export function reasonText(errorClass, ms) {
  switch (errorClass) {
    case 'Timeout':
      return ms !== undefined ? `Timeout after ${ms}ms` : 'Timeout';
    case 'RateLimited':
      return 'Rate limit exceeded';
    case 'Upstream5xx':
      return 'Service unavailable';
    case 'Auth':
    case 'Unauthorized':
    case 'Forbidden':
    case 'AuthenticationFailed':
      return 'Authentication failed';
    default:
      return errorClass.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
  }
}
/** The error class the SDK gives the simulated failures (`classifyHttpError`): a class, never an HTTP code. */
const simulatedClass = (mode) =>
  mode === 'slow' ? 'Timeout' : mode === 'fail429' || mode === 'recover429' ? 'RateLimited' : 'Upstream5xx';
const simulatedNote = (mode) =>
  mode === 'slow'
    ? 'simulated slow response'
    : mode === 'fail429' || mode === 'recover429'
      ? 'simulated 429'
      : 'simulated 503';
/**
 * One row per attempt, built from the record.
 * - A retried attempt has its own failed model span (`sf.ai.attempt`, `durationMs`, which includes the wait before it).
 * - The last attempt on a provider the router left has no span of its own; the router span's `hop.<n>.error` stands for it.
 * - The serving model is the last ok model span.
 *
 * The ok model span's own `durationMs` only covers the time after the stream ended (a few ms), so "Completed in" is the
 * span's `startMs` (the end of the stream) minus the end of the span before it and the backoff the SDK waited.
 */
export function buildOutcome(record, ctx) {
  const spans = record.spans.filter(isModel);
  const router = [...record.spans].reverse().find((s) => s.kind === 'router');
  const hopCount = Number(router?.attributes?.['sf.ai.router.fallback_hops'] ?? 0);
  const hops = Array.from({ length: hopCount }, (_, i) => ({
    provider: router?.attributes?.[`sf.ai.router.hop.${i}.provider`] ?? '',
    error: router?.attributes?.[`sf.ai.router.hop.${i}.error`]
  }));
  const completed = record.status === 'completed';
  const ok = completed ? [...spans].reverse().find((s) => s.state === 'ok') : undefined;
  const nameOf = (id) => {
    const i = ctx.ids.indexOf(id ?? '');
    return i >= 0 ? ctx.names[i] : (id ?? 'model');
  };
  const servedId = ok?.provider ?? (completed ? router?.provider : undefined);
  // A failed span can come without a provider (the last call of the run): it belongs to the provider the router last chose.
  const lastRouted = router?.provider ?? ctx.ids[0];
  const ownerOf = (s) => s.provider ?? lastRouted;
  const failedStatus = (id, cls) => {
    if (ctx.stop && !completed && id === lastRouted && !hops.some((h) => h.provider === id))
      return `Failed (${ctx.stop === 'text' ? 'after text started' : 'after a tool call started'})`;
    const simulated = ctx.simulated?.[id];
    const c = cls ?? (simulated ? simulatedClass(simulated) : 'ModelError');
    return `Failed (${c}${simulated ? `, ${simulatedNote(simulated)}` : ''})`;
  };
  /** The same class `failedStatus` shows, as a reason. A stop condition has no class: its status already says why. */
  const failedReason = (id, cls, ms) => {
    if (ctx.stop && !completed && id === lastRouted && !hops.some((h) => h.provider === id)) return undefined;
    const simulated = ctx.simulated?.[id];
    return reasonText(cls ?? (simulated ? simulatedClass(simulated) : 'ModelError'), ms);
  };
  const rows = [];
  for (const [position, id] of ctx.ids.entries()) {
    const own = spans.filter((s) => s.state === 'error' && ownerOf(s) === id);
    const hop = hops.find((h) => h.provider === id);
    own.forEach((s) => {
      const attempt = Number(s.attributes?.['sf.ai.attempt'] ?? 1);
      const wait = Number(s.attributes?.['sf.ai.retry_delay_ms'] ?? 0);
      const detail = [
        s.durationMs !== undefined ? `after ${s.durationMs} ms${wait ? ` (incl. ${wait} ms backoff)` : ''}` : '',
        attempt > 1 ? `retry ${attempt - 1}` : ''
      ]
        .filter(Boolean)
        .join(' \u00b7 ');
      const reason = failedReason(id, hop?.error, ctx.mode === 'slow' ? ctx.thresholdMs : s.durationMs);
      rows.push({
        name: nameOf(id),
        tone: 'failed',
        status: failedStatus(id, hop?.error),
        detail,
        ...(reason ? { reason } : {})
      });
    });
    if (hop) {
      const reason = failedReason(id, hop.error, ctx.thresholdMs);
      rows.push({
        name: nameOf(id),
        tone: 'failed',
        status: failedStatus(id, hop.error),
        detail: hop.error === 'Timeout' ? `exceeded the ${ctx.thresholdMs} ms switch threshold` : '',
        ...(reason ? { reason } : {})
      });
    }
    if (ok && id === servedId) {
      const previous = Math.max(0, ...spans.filter((s) => s.state === 'error').map(spanEnd));
      // The last attempt on a provider the router left has no span, but its backoff happened: SDK rule initial * 2^retryIndex, capped.
      const unspanned =
        hops.length && ctx.retry.maxAttempts > 1
          ? Math.min(ctx.retry.maxDelayMs, ctx.retry.initialDelayMs * 2 ** (ctx.retry.maxAttempts - 2))
          : 0;
      // A timed-out last attempt waited the whole threshold.
      const timedOut = hops.some((h) => h.error === 'Timeout') ? ctx.thresholdMs : 0;
      const ms =
        ok.startMs !== undefined
          ? Math.max(
              0,
              Math.round(
                ok.startMs - previous - Number(ok.attributes?.['sf.ai.retry_delay_ms'] ?? 0) - unspanned - timedOut
              )
            )
          : ok.durationMs;
      rows.push({
        name: nameOf(id),
        tone: 'ok',
        status: 'Succeeded',
        detail: ms !== undefined ? `Completed in ${ms} ms` : ''
      });
    } else if (ctx.stop && !completed && position > ctx.ids.indexOf(lastRouted) && !own.length) {
      rows.push({
        name: nameOf(id),
        tone: 'skipped',
        status: 'Not used',
        detail: 'fallback blocked by the stop condition'
      });
    }
  }
  const served = servedId && completed ? { providerId: servedId, name: nameOf(servedId) } : undefined;
  return { rows: rows.map((r, i) => ({ ...r, index: i + 1 })), ...(served ? { served } : {}), failed: !completed };
}
