/** Pure helpers for the stream strip. Live numbers are estimates (4 characters per token) and are shown with `≈`. */
export const estimateTokens = (chars) => Math.round(chars / 4);
export const tokensPerSecond = (tokens, elapsedMs) => (elapsedMs > 0 ? Math.round(tokens / (elapsedMs / 1000)) : 0);
export function formatDuration(ms) {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} seconds`;
}
export function finalMetrics(record) {
  const span = [...(record?.spans ?? [])].reverse().find((s) => s.kind === 'model');
  if (!span) return {};
  const ttft = Number(span.attributes?.['sf.ai.time_to_first_token_ms']);
  return {
    tokens: span.tokenCounts?.output,
    ttftMs: Number.isFinite(ttft) && span.attributes?.['sf.ai.time_to_first_token_ms'] !== undefined ? ttft : undefined,
    durationMs: span.durationMs
  };
}
/** `148 tokens · TTFT 12 ms · 3.6 s`; parts the record does not carry are left out. */
export function metricsText(m) {
  return [
    m.tokens !== undefined ? `${m.tokens} tokens` : '',
    m.ttftMs !== undefined ? `TTFT ${Math.round(m.ttftMs)} ms` : '',
    m.durationMs !== undefined ? formatDuration(m.durationMs) : ''
  ]
    .filter(Boolean)
    .join(' \u00b7 ');
}
/** The last assistant message of a record. */
export const finalText = (record) => [...record.messages].reverse().find((m) => m.role === 'assistant')?.text ?? '';
