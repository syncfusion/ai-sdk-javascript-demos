/** Builds one inspector entry from a live run record. Only values the record holds are filled. */
export function fromRecord(id, prompt, answer, record) {
  const models = record.spans.filter(
    (s) => s.kind === 'model' && s.attributes?.['sf.ai.purpose'] !== 'follow_up_suggestions'
  );
  const ok = [...models].reverse().find((s) => s.state === 'ok');
  const router = [...record.spans].reverse().find((s) => s.kind === 'router');
  const tools = record.spans.filter((s) => s.kind === 'tool');
  const hops = Number(router?.attributes?.['sf.ai.router.fallback_hops'] ?? 0);
  const retries = models.filter((s) => s.state === 'error').length;
  const tokens = models.filter((s) => s.tokenCounts);
  const outcome =
    record.status === 'completed'
      ? retries > 0 || hops > 0
        ? 'recovered'
        : 'success'
      : record.status === 'cancelled'
        ? 'stopped'
        : record.failureReason === 'policy_blocked'
          ? 'blocked'
          : record.failureReason === 'schema_invalid'
            ? 'invalid-output'
            : 'failed';
  const durations = record.spans
    .map((s) => (s.durationMs === undefined ? undefined : (s.startOffset ?? 0) + s.durationMs))
    .filter((n) => n !== undefined);
  return {
    id,
    prompt,
    answer,
    outcome,
    provider: ok?.provider ?? router?.provider,
    modelId: ok?.modelId ?? router?.modelId,
    ...(durations.length ? { durationMs: Math.max(...durations) } : {}),
    ...(tokens.length
      ? {
          inputTokens: tokens.reduce((n, s) => n + (s.tokenCounts?.input ?? 0), 0),
          outputTokens: tokens.reduce((n, s) => n + (s.tokenCounts?.output ?? 0), 0)
        }
      : {}),
    ...(record.failureReason ? { errorCode: record.failureReason } : {}),
    retries,
    // The router's own message, shown as the SDK reports it.
    ...(hops > 0
      ? { fallbackReason: String(router?.attributes?.['sf.ai.router.hop.0.error'] ?? 'Fallback used') }
      : {}),
    toolCalls: tools.length,
    toolTimingReported: tools.every((s) => s.durationMs !== undefined),
    spans: record.spans,
    raw: record
  };
}
