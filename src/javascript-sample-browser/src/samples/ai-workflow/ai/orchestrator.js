import { takeModelError } from '../../../sdk/model-mode';
import { FixedReplies, fastPath, opensReviews, postProcess, route, routerMessage } from './agents';
import { ACCOUNT_REF_PREFIX, ErrorCodes, REVIEW_KIND_BY_TOOL } from './contracts';
import { buildInsights, tokenCounts } from './diagnostics';
import {
  BANKING_IDENTITY,
  DUPLICATE_REVIEW_TEXT,
  OPEN_REVIEW_TEXT,
  evaluateScope,
  refusal,
  reviewSignature
} from './governance';
const FAILURES = {
  timeout: { code: 'timeout', text: 'That took too long. Please try again.' },
  token_budget_exceeded: {
    code: 'token_budget_exceeded',
    text: 'That request was too big. Try asking one thing at a time.'
  },
  key_rejected: {
    code: 'key_rejected',
    text: 'The AI provider rejected the key. Connect a different AI provider.',
    openSettings: true
  },
  model_not_found: {
    code: 'model_not_found',
    text: "The selected model wasn't found. Open the provider connection and check the model name.",
    openSettings: true
  },
  rate_limited: {
    code: 'rate_limited',
    text: 'Your AI provider is busy or your quota is used up. Try again in a moment.'
  },
  endpoint_unreachable: {
    code: 'endpoint_unreachable',
    text: "The assistant can't reach your AI provider right now. Check the provider connection and try again."
  },
  model_request_rejected: {
    code: 'model_request_rejected',
    text: "The AI provider couldn't complete the chat request. Check the model and its tool-calling support.",
    openSettings: true
  },
  unknown_error: { code: 'unknown_error', text: "The assistant couldn't finish this response." }
};
/**
 * Maps a failure to a fixed, readable message from keywords and the HTTP status only. Provider text is never shown,
 * so nothing a provider echoes back (a key fragment, a prompt) reaches the screen.
 */
export function classifyFailure(hint) {
  const lower = hint.toLowerCase();
  const status = Number(/http[ /]*(\d{3})/i.exec(lower)?.[1] ?? /\b(4\d\d|5\d\d)\b/.exec(lower)?.[1] ?? NaN);
  if (lower.includes('guardrail'))
    return { code: 'guardrail_blocked', text: refusal('promptInjection')?.text ?? FAILURES.unknown_error.text };
  if (/token_budget|input_too_long|context_length|token budget/.test(lower)) return FAILURES.token_budget_exceeded;
  if (/timeout|timed out/.test(lower)) return FAILURES.timeout;
  if (status === 401 || status === 403 || /auth_rejected|unauthorized|forbidden|key_rejected/.test(lower))
    return FAILURES.key_rejected;
  if (status === 404 || lower.includes('model_not_found')) return FAILURES.model_not_found;
  if (status === 429 || /rate_limit|rate limit|quota/.test(lower)) return FAILURES.rate_limited;
  if (status === 400 || lower.includes('stream_malformed')) return FAILURES.model_request_rejected;
  if (/unreachable|network|failed to fetch/.test(lower) || (status >= 500 && status <= 599))
    return FAILURES.endpoint_unreachable;
  return FAILURES.unknown_error;
}
const newId = (prefix) => `${prefix}-${crypto.randomUUID().replace(/-/g, '')}`;
/** Edits a card may send back. Anything else, or a changed fixed field, denies the call. */
export function validateEdits(review, edits) {
  const original = review.toolArguments;
  if (!edits || !Object.keys(edits).length)
    return review.kind === 'contactChoice' || (review.kind === 'contactAdd' && !original.accountRef) ? null : original;
  const keys = Object.keys(edits);
  const only = (...allowed) => keys.every((k) => allowed.includes(k));
  const isRef = (v) => typeof v === 'string' && v.startsWith(ACCOUNT_REF_PREFIX);
  switch (review.kind) {
    case 'transfer':
    case 'contactDelete':
      return null;
    case 'contactChoice': {
      const ids = Array.isArray(original.candidateIds) ? original.candidateIds.map(String) : [];
      return only('selectedContactId') && ids.includes(String(edits.selectedContactId))
        ? { ...original, ...edits }
        : null;
    }
    case 'contactAdd':
      return only('name', 'accountRef') && isRef(edits.accountRef) ? { ...original, ...edits } : null;
    case 'contactEdit': {
      if (!only('newName', 'accountRef')) return null;
      const changeAccount = original.changeAccount === true;
      if (changeAccount !== isRef(edits.accountRef)) return null;
      return { ...original, ...edits };
    }
    default:
      return null;
  }
}
/**
 * The banking assistant: scope gate, input guardrails, intent routing, then one runner per planned agent. Every
 * review card is opened, validated and closed here; the view only renders events and reports decisions.
 */
export function createOrchestrator(deps) {
  const { memory, reviews, limiter, ledger, context, spans } = deps;
  let conversationId = newId('chat');
  const pending = new Map();
  let openReview = null;
  /** Passes every SDK update through and keeps memory, the paused-run table and the open review current. */
  async function* observe(run, updates) {
    let autoDeny = null;
    for await (const update of updates) {
      const p = update.payload;
      switch (update.eventKind) {
        case 'text.delta':
          if (typeof p.text === 'string') run.text += p.text;
          break;
        case 'tool.call':
          run.toolInputs.push(p.input);
          break;
        case 'approval.requested': {
          const toolCallId = String(p.toolCallId);
          const toolName = String(p.toolName);
          const input = p.input && typeof p.input === 'object' ? p.input : {};
          // The bank's own check runs before any card: a transfer over the limit never asks for a confirmation.
          const signature = reviewSignature(update.runId, toolName, input);
          const repeat = reviews.isRepeat(signature);
          const violation = repeat ? null : reviews.precheck(toolName, input);
          const opened = violation || repeat ? null : reviews.open(toolName, toolCallId, signature);
          if (repeat || violation || opened !== 'opened') {
            const reason = repeat
              ? DUPLICATE_REVIEW_TEXT
              : (violation?.message ?? (opened === 'rateLimited' ? 'rate_limited' : 'review_already_open'));
            autoDeny = { runId: update.runId, toolCallId, reason };
            if (violation) run.deniedReason = violation.message;
            yield { kind: 'update', agent: run.agent, update };
            yield {
              kind: 'precheckDenied',
              agent: run.agent,
              toolName,
              message: repeat
                ? DUPLICATE_REVIEW_TEXT
                : (violation?.message ??
                  (opened === 'rateLimited'
                    ? "You've opened several requests in a short time. Try again in a few minutes."
                    : OPEN_REVIEW_TEXT))
            };
            continue;
          }
          const kind = REVIEW_KIND_BY_TOOL[toolName];
          if (kind) {
            openReview = {
              runId: update.runId,
              toolCallId,
              toolName,
              kind,
              toolArguments: input,
              expiresAt: Date.now() + 5 * 60_000,
              agent: run.agent
            };
            yield { kind: 'update', agent: run.agent, update };
            yield { kind: 'reviewOpened', review: openReview };
            continue;
          }
          break;
        }
        case 'run.completed':
        case 'run.failed':
        case 'run.cancelled':
          finish(update, run);
          break;
        default:
          break;
      }
      yield { kind: 'update', agent: run.agent, update };
      if (update.eventKind === 'run.failed') {
        const record = p.record;
        yield {
          kind: 'runFailed',
          agent: run.agent,
          failure: classifyFailure(`${record.failureReason ?? ''} ${takeModelError()}`)
        };
      }
      if (
        update.eventKind === 'run.completed' ||
        update.eventKind === 'run.failed' ||
        update.eventKind === 'run.cancelled'
      ) {
        const r = deps.runners();
        yield {
          kind: 'insights',
          insights: buildInsights(
            p.record,
            run.agent,
            performance.now() - run.startedAt,
            r?.description ?? '',
            run.toolInputs,
            r?.modelName,
            deps.spans.spans
          )
        };
      }
    }
    // The card could not open (a rule blocks it, another review is open, or too many write reviews): deny the pause.
    if (autoDeny) {
      context.current = { conversationId, runId: autoDeny.runId };
      yield* observe(
        run,
        run.runner.resumeStreaming(autoDeny.runId, autoDeny.toolCallId, false, {
          approverIdentity: BANKING_IDENTITY,
          denialReason: autoDeny.reason
        })
      );
    }
  }
  function finish(update, run) {
    pending.delete(update.runId);
    reviews.cancel();
    openReview = null;
    if (update.eventKind === 'run.completed') {
      // A run whose only tool call was denied ends without a model reply; the bank's reason becomes the answer.
      if (!run.text.trim() && run.deniedReason) run.text = run.deniedReason;
      if (run.text.trim()) memory.addAssistant(run.text, run.agent);
    }
  }
  async function* runAgent(agent, text, history, signal) {
    const runner = deps.runners()?.agents[agent];
    if (!runner) return;
    const runId = newId('run');
    const run = { agent, runner, text: '', startedAt: performance.now(), toolInputs: [] };
    pending.set(runId, run);
    yield { kind: 'agentStarted', agent, runId };
    context.current = { conversationId, runId, signal };
    yield* observe(
      run,
      runner.runStreaming(
        {
          messages: [...history, { role: 'user', content: text }],
          scope: `tenant:${BANKING_IDENTITY.tenantId}`
        },
        { id: runId, abortSignal: signal }
      )
    );
  }
  return {
    get conversationId() {
      return conversationId;
    },
    get openReview() {
      return reviews.hasOpenReview ? openReview : null;
    },
    async *send(userText, signal) {
      // 1. Readiness: without a connected provider nothing can run.
      const runners = deps.runners();
      if (!runners) {
        yield { kind: 'setupRequired' };
        return;
      }
      // 2. Scope gate: empty, rate limit, length, off-topic and history changes. Deterministic, no model call.
      const verdict = evaluateScope(userText, limiter);
      if (!verdict.allowed) {
        const notice = refusal(verdict.reason ?? 'outOfScope');
        if (notice) yield { kind: 'refusal', notice };
        return;
      }
      // 3. One approval card at a time: answer it before anything new starts.
      if (reviews.hasOpenReview) {
        yield { kind: 'fixedReply', text: OPEN_REVIEW_TEXT };
        return;
      }
      // 4. Input guardrails (SDK): mask account numbers and block prompt injection.
      const guardStarted = performance.now();
      const inspection = await deps.guardrails.inspectInput(userText, BANKING_IDENTITY);
      const guardMs = Math.round(performance.now() - guardStarted);
      if (!inspection.isAllowed) {
        yield { kind: 'refusal', notice: refusal('promptInjection') };
        return;
      }
      // Everything after this point, including the router, sees only the masked text.
      const text = inspection.processedContent;
      const history = memory.history();
      // 5. Route: a greeting or thanks needs no model; anything else goes to the router runner.
      let decision = fastPath(text);
      const fast = decision !== null;
      const started = performance.now();
      let routerTokens = {};
      if (!decision) {
        try {
          const routed = await route(
            runners.router,
            routerMessage(text, memory.lastAssistantText, memory.currentAgent),
            signal
          );
          spans.recordRouter(routed.decision, performance.now() - started, routed.record, runners.modelName);
          if (!routed.decision) {
            yield {
              kind: 'routerFailed',
              failure: classifyFailure(`${routed.record?.failureReason ?? 'timeout'} ${takeModelError()}`)
            };
            return;
          }
          decision = postProcess(routed.decision);
          routerTokens = tokenCounts(routed.record);
        } catch (error) {
          if (signal.aborted) return;
          spans.recordRouter(null, performance.now() - started);
          yield {
            kind: 'routerFailed',
            failure: classifyFailure(error instanceof Error ? error.message : String(error))
          };
          return;
        }
      }
      memory.addUser(text);
      yield {
        kind: 'routed',
        decision,
        source: fast ? 'fast' : 'model',
        guardMs,
        ms: Math.round(performance.now() - started),
        inputTokens: routerTokens.input,
        outputTokens: routerTokens.output,
        findings: inspection.findings.map((f) => `${f.ruleId} (${f.actionTaken})`)
      };
      // 6. Some decisions are answered without an agent: greeting, thanks, refusal, clarify.
      if (decision.reply !== 'none' || !decision.intents.length) {
        switch (decision.reply) {
          case 'greeting':
            memory.addAssistant(FixedReplies.greeting);
            yield { kind: 'fixedReply', text: FixedReplies.greeting };
            break;
          case 'thanks':
            memory.addAssistant(FixedReplies.thanks);
            yield { kind: 'fixedReply', text: FixedReplies.thanks };
            break;
          case 'historyReadOnly':
            yield { kind: 'refusal', notice: refusal('historyReadOnly') };
            break;
          case 'outOfScope':
            yield { kind: 'refusal', notice: refusal('outOfScope') };
            break;
          default:
            yield { kind: 'fixedReply', text: FixedReplies.clarify };
        }
        return;
      }
      // 7. Read-only agents run first (the router sorted them). Only one agent that opens a review runs per message.
      let hasReview = false;
      let droppedReview = false;
      const plan = decision.intents.filter((agent) => {
        if (!opensReviews(agent)) return true;
        if (hasReview) {
          droppedReview = true;
          return false;
        }
        return (hasReview = true);
      });
      for (const agent of plan) {
        let stop = false;
        for await (const event of runAgent(agent, text, history, signal)) {
          yield event;
          if (event.kind === 'reviewOpened') stop = true;
          if (
            event.kind === 'update' &&
            (event.update.eventKind === 'run.failed' || event.update.eventKind === 'run.cancelled')
          )
            stop = true;
        }
        if (stop) return;
      }
      if (droppedReview) yield { kind: 'fixedReply', text: FixedReplies.oneReviewAtATime };
    },
    /** The card's answer. Only the open card, once, with edits the card is allowed to make. */
    async *decide(toolCallId, decision, signal) {
      const review = openReview;
      if (!review || review.toolCallId !== toolCallId) return;
      const run = pending.get(review.runId);
      if (!run) return;
      const outcome = reviews.decide(toolCallId);
      if (outcome === 'ignored') return;
      let approved = decision.result === 'approved';
      let input = null;
      let denialReason;
      if (outcome === 'expired') {
        approved = false;
        denialReason = ErrorCodes.reviewExpired;
      } else if (approved) {
        input = validateEdits(review, decision.editedArguments);
        if (!input) {
          approved = false;
          denialReason = 'invalid_review_edits';
        }
      } else {
        denialReason = 'denied by customer';
      }
      openReview = null;
      yield {
        kind: 'reviewClosed',
        toolCallId,
        outcome: outcome === 'expired' ? 'expired' : approved ? 'approved' : 'denied'
      };
      if (!approved)
        run.deniedReason =
          outcome === 'expired' ? 'This request expired. Nothing was changed.' : 'Cancelled. Nothing was changed.';
      context.current = {
        conversationId,
        runId: review.runId,
        approvedToolCallId: approved ? toolCallId : undefined,
        signal
      };
      yield* observe(
        run,
        run.runner.resumeStreaming(review.runId, toolCallId, approved, {
          approverIdentity: BANKING_IDENTITY,
          abortSignal: signal,
          ...(approved && input ? { editedInput: input } : {}),
          ...(denialReason ? { denialReason } : {})
        })
      );
    },
    /** Points the assistant at another chat thread: its own memory, ledger and id. An open review in the old thread is cancelled. */
    use(id) {
      if (id === conversationId) return;
      pending.clear();
      reviews.cancel();
      openReview = null;
      conversationId = id;
      memory.use(id);
    },
    /** A deleted thread: forget its memory and contacts. */
    forget(id) {
      memory.drop(id);
      ledger.clear(id);
    },
    /** Clear chat: drop memory, paused runs, the open review and the contact ledger; start a new conversation. */
    clear() {
      memory.clear();
      pending.clear();
      reviews.cancel();
      openReview = null;
      ledger.clear(conversationId);
      conversationId = newId('chat');
    }
  };
}
