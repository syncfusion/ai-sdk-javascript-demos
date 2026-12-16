import { statusTool } from '../shared/status-tool';
import { SfRunner } from '@syncfusion/ai-core';
import { endRun, startRun, stopRun } from '../../sdk/abort';
import { pipeRun } from '../../sdk/bridge';
import { runCostUsd, tokenCounts } from '../../sdk/cost';
import { toRunInput } from '../../sdk/history';
import { getConnection, liveProviderId, sessionModel, withOptions } from '../../sdk/model-mode';
import { fromRecord } from './diagnostics';
import { STATUS_TOOL, caseFor } from './obs-cases';
export const MAX_RUNS = 20;
/** The last `MAX_RUNS` runs, newest first. */
export function createRunStore(max = MAX_RUNS) {
  const runs = [];
  return {
    runs,
    add(run) {
      runs.unshift(run);
      if (runs.length > max) runs.length = max;
    },
    get(id) {
      return runs.find((r) => r.id === id);
    },
    clear() {
      runs.length = 0;
    }
  };
}
const INSTRUCTIONS =
  'You are a concise engineering assistant. Answer in Markdown. Use the get_service_status tool when asked about a service status.';
/** `requestOptions` supplies the temperature and token limit of each model call; they come from the sample's Settings tab. */
export function createObsRunner(requestOptions = () => ({})) {
  const runners = new Map();
  let counter = 0;
  const providerId = () => liveProviderId();
  const runnerFor = (id) => {
    let r = runners.get(id);
    if (!r) {
      r = new SfRunner({
        provider: withOptions(sessionModel(), requestOptions),
        instructions: INSTRUCTIONS,
        isSpanTimingEnabled: true,
        tools: [statusTool(STATUS_TOOL)]
      });
      runners.set(id, r);
    }
    return r;
  };
  let active;
  return {
    /** Sends the prompt through `SfRunner` and the shared bridge; resolves with the finished run (without evaluation). */
    async execute(args, hooks = {}) {
      const writer = args.responseWriter;
      if (!writer) return undefined;
      const prompt = args.prompt ?? '';
      const t0 = performance.now();
      const run = {
        id: `run-${(counter += 1)}`,
        traceId: '',
        prompt,
        answer: '',
        at: new Date(),
        status: 'running',
        case: caseFor(prompt),
        costUsd: null,
        assistStages: [
          {
            name: 'Prompt submitted',
            api: 'AIAssistView',
            startMs: 0,
            durationMs: 0,
            details: { 'Prompt characters': String(prompt.length) }
          },
          {
            name: 'promptRequest event',
            api: 'promptRequest',
            startMs: 0,
            durationMs: 0,
            details: { Handler: 'sample respond()' }
          }
        ]
      };
      active = args.messageId;
      const signal = startRun(args.messageId);
      hooks.onStart?.(run);
      let first = null;
      let record;
      try {
        record = await pipeRun(
          writer,
          runnerFor(providerId()).runStreaming(toRunInput(args), { abortSignal: signal }),
          undefined,
          {
            onEvent: (u) => {
              if (u.eventKind === 'text.delta' && typeof u.payload.text === 'string') {
                first ??= performance.now();
                run.answer += u.payload.text;
                hooks.onText?.(run);
              }
            }
          }
        );
      } finally {
        endRun(args.messageId);
        active = undefined;
      }
      const wall = Math.round(performance.now() - t0);
      if (first !== null) run.ttftMs = Math.round(first - t0);
      run.assistStages.push({
        name: 'Response rendered',
        api: 'ResponseWriter.completeResponse',
        startMs: wall,
        durationMs: 0,
        details: { 'Answer characters': String(run.answer.length) }
      });
      if (!record) {
        run.status = signal.aborted ? 'stopped' : 'failed';
        run.durationMs = wall;
        hooks.onEnd?.(run);
        return run;
      }
      run.record = record;
      run.traceId = record.id;
      run.diag = fromRecord(run.id, prompt, run.answer, record);
      run.durationMs = run.diag.durationMs ?? wall;
      run.status =
        record.status === 'cancelled' || signal.aborted
          ? 'stopped'
          : record.status === 'completed'
            ? 'completed'
            : 'failed';
      const counts = tokenCounts(record);
      run.inputTokens = counts.input;
      run.outputTokens = counts.output;
      const fallbackModel = getConnection().model ?? '';
      run.costUsd = runCostUsd(
        record.spans
          .filter((s) => s.kind === 'model')
          .map((s) => ({ inputTokens: s.tokenCounts?.input, outputTokens: s.tokenCounts?.output })),
        fallbackModel
      );
      hooks.onEnd?.(run);
      return run;
    },
    stop: () => stopRun(active),
    rebuild: () => {
      runners.clear();
    }
  };
}
