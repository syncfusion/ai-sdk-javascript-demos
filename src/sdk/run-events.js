/**
 * Drains a run (and its resumes) and returns the final record, for samples that draw their own panels instead of
 * writing into AI Assist View. Throws only on SDK errors (bad schema, resume of a run that is not paused).
 */
export async function consumeRun(updates, resume, h) {
  let stream = updates;
  let record;
  while (stream) {
    let next = null;
    for await (const u of stream) {
      h.onEvent?.(u);
      const p = u.payload;
      switch (u.eventKind) {
        case 'text.delta':
          if (typeof p.text === 'string' && p.text) h.onText?.(p.text);
          break;
        case 'tool.call':
          h.onToolCall?.({ toolCallId: String(p.toolCallId), toolName: String(p.toolName), input: p.input });
          break;
        case 'tool.result':
          h.onToolResult?.({
            toolCallId: String(p.toolCallId),
            toolName: String(p.toolName),
            text: String(p.text ?? ''),
            failed: Boolean(p.failed)
          });
          break;
        case 'span.recorded':
          h.onSpan?.(p.span);
          break;
        case 'approval.requested':
          if (h.onApproval && resume) {
            const pending = { ...p, runId: u.runId };
            const d = await h.onApproval(pending);
            next = resume(u.runId, pending.toolCallId, d.approved, {
              denialReason: d.denialReason,
              editedInput: d.editedInput
            });
          }
          break;
        case 'run.completed':
        case 'run.failed':
        case 'run.cancelled':
          record = p.record;
          break;
        default:
          break;
      }
    }
    stream = next;
  }
  return record;
}
