import { disposeSurfaces } from '../../../a2ui/surface';
import { createChatView } from '../../../chat/chat-view';
import { endRun, startRun, stopRun } from '../../../sdk/abort';
import { getConnection, getModelOptions, sessionModel, withOptions } from '../../../sdk/model-mode';
import { AGENT_LABEL, AGENTS, createAgentRunner, createThreadMemory, createRouterRunner, preamble } from '../ai/agents';
import { ToolNames, createContactLedger, createSecureInputVault, parseEnvelope } from '../ai/contracts';
import { createSpanLog } from '../ai/diagnostics';
import {
  BANKING_IDENTITY,
  OPEN_REVIEW_TEXT,
  createAuditSink,
  createGuardrails,
  createRateLimiter,
  createReviewPolicy,
  createToolAuthorization
} from '../ai/governance';
import { classifyFailure, createOrchestrator } from '../ai/orchestrator';
import { createBankingTools } from '../ai/tools';
import { createResultTemplates } from './result-cards';
import { createReviewCards } from './review-cards';
const DISCLAIMER = 'Transfers are recorded in this sample app. No money leaves it.';
const SETUP_TEXT = 'Connect an AI provider to run this sample.';
/** Example prompts shown as suggestions in the AI Assist View. */
const EXAMPLE_PROMPTS = [
  'Send $50 to Sarah Jenkins for dinner and tell me my remaining balance.',
  'What did I spend on coffee last month?',
  'Add Maria Lopez as a contact',
  'Show my account details and QR code'
];
/** The shared temperature and token limit from the provider connection dialog. */
export const defaultSettings = () => ({ ...getModelOptions() });
/** Everything the AI side needs, built once per mounted sample. Runners are rebuilt when the provider changes. */
export function createAssistantStack(bank) {
  const ledger = createContactLedger();
  const vault = createSecureInputVault();
  const context = {};
  const limiter = createRateLimiter();
  const reviews = createReviewPolicy(bank, ledger, limiter, context);
  const authorization = createToolAuthorization(reviews);
  const guardrails = createGuardrails();
  const auditSink = createAuditSink();
  const spans = createSpanLog();
  const tools = createBankingTools({ bank, ledger, vault, context });
  const memory = createThreadMemory();
  let runners = null;
  let settings = defaultSettings();
  const orchestrator = createOrchestrator({
    bank,
    memory,
    reviews,
    limiter,
    ledger,
    context,
    spans,
    runners: () => runners,
    guardrails: guardrails
  });
  /** The router and the agents run the connected provider through the proxy. */
  function rebuild() {
    const connection = getConnection();
    const options = () => ({
      temperature: settings.temperature,
      maxOutputTokens: settings.maxOutputTokens
    });
    const agentModel = withOptions(sessionModel(), options);
    const routerModel = withOptions(sessionModel(), options);
    const agents = Object.fromEntries(
      Object.keys(AGENTS).map((id) => [
        id,
        createAgentRunner(AGENTS[id], {
          provider: agentModel,
          tools,
          identity: BANKING_IDENTITY,
          authorization,
          guardrails,
          auditSink,
          // Never export prompts, answers or tool data; spans keep only allowed attributes.
          telemetry: { tracer: spans.tracer },
          instructionsFor: (def) =>
            `${preamble(bank.account.holderName.split(' ')[0], bank.now())}\n\n${def.instructions}`
        })
      ])
    );
    runners = {
      router: createRouterRunner(routerModel),
      agents,
      description: connection.connected
        ? `${connection.provider ?? 'Provider'} · ${connection.model ?? ''}`
        : 'Not connected',
      modelName: connection.model ?? ''
    };
  }
  rebuild();
  return {
    bank,
    vault,
    auditSink,
    spans,
    orchestrator,
    get settings() {
      return settings;
    },
    rebuild,
    /** Settings tab: Apply. Rebuilds the runners with the new request settings. */
    apply(next) {
      settings = { ...settings, ...next };
      rebuild();
    }
  };
}
/** The Assistant page. Native AI Assist View items for text; banking cards through `uiTemplates`. */
export function mountAssistant(host, stack, hooks) {
  const { bank, orchestrator } = stack;
  const first = bank.account.holderName.split(' ')[0].replace(/[<>&"']/g, '');
  const banner = `<div class="bk-banner"><h2>Hi ${first}, what would you like to do?</h2><p>Check your balance, review spending, send money or manage contacts.</p></div>`;
  const results = createResultTemplates(bank);
  const cards = createReviewCards(bank, stack.vault);
  let view;
  let activeMessage;
  const syncHint = () => {
    if (!view) return;
    view.disclaimerContent = orchestrator.openReview ? OPEN_REVIEW_TEXT : DISCLAIMER;
  };
  const notice = (writer, data) => {
    // The card's button is plain markup (no data-assist-action), so a click does not become a chat message; the host listener below opens the settings.
    void writer.showUi({ type: 'bank-notice', data }, false);
  };
  /** Result cards for read tools and the confirmed changes. Data is the bank's own tool result. */
  function resultCard(writer, toolName, text, input) {
    const env = parseEnvelope(text);
    if (!env?.ok || !env.data) return;
    const d = env.data;
    const show = (type, data) => {
      void writer.showUi({ type, data }, false);
    };
    switch (toolName) {
      case ToolNames.searchTransactions:
        if (Number(d.count) > 0) show('bank-transactions', d);
        break;
      case ToolNames.spendingSummary:
        show('bank-spending', d);
        break;
      case ToolNames.compareSpending:
        show('bank-spending-compare', d);
        break;
      case ToolNames.listRecurringPayments:
        if (Number(d.count) > 0) show('bank-recurring', d);
        break;
      case ToolNames.getStatement:
        show('bank-statement', d);
        break;
      // A contact lookup on its way to a transfer or a change needs no card; a listing does.
      case ToolNames.findContact:
        if (!input?.name && Array.isArray(d.matches) && d.matches.length) show('bank-contacts', d);
        break;
      case ToolNames.getAccountSummary:
        show('bank-account', d);
        break;
      case ToolNames.getReceiveDetails:
        show('bank-receive', d);
        break;
      case ToolNames.sendMoney:
        show('bank-transfer-result', d);
        break;
      case ToolNames.addContact:
        show('bank-contact-result', { action: 'added', ...d });
        break;
      case ToolNames.updateContact:
        show('bank-contact-result', { action: 'updated', ...d });
        break;
      case ToolNames.deleteContact:
        show('bank-contact-result', { action: 'deleted', ...d });
        break;
      default:
        break;
    }
  }
  /** Writes one stream of assistant events; returns the review card it opened, if any. */
  async function consume(events, writer, turn) {
    let review = null;
    for await (const event of events) {
      hooks.summary.event(event);
      switch (event.kind) {
        case 'setupRequired':
          notice(writer, { tone: 'setup', text: SETUP_TEXT, actionLabel: 'Connect AI provider' });
          break;
        case 'refusal':
          notice(writer, { tone: 'refusal', text: event.notice.text });
          break;
        case 'fixedReply':
          writer.appendResponseText(event.text);
          turn.sawText = true;
          break;
        case 'routerFailed':
        case 'runFailed':
          turn.failure = event.failure;
          break;
        // Guardrails and routing are sample-code steps, not tools: the Run timeline and Diagnostics show them.
        case 'agentStarted':
          turn.sawText = false;
          turn.fallbackText = '';
          turn.agent = AGENT_LABEL[event.agent];
          turn.agentRow = `agent-${crypto.randomUUID()}`;
          void writer.addToolCall({ toolCallId: turn.agentRow, server: 'Specialist', tool: turn.agent }, false);
          break;
        case 'precheckDenied':
          turn.fallbackText = event.message;
          break;
        case 'reviewOpened':
          review = event.review;
          break;
        case 'reviewClosed':
          if (event.outcome !== 'approved')
            turn.fallbackText =
              event.outcome === 'expired'
                ? 'This request expired. Nothing was changed.'
                : 'Cancelled. Nothing was changed.';
          break;
        case 'insights':
          hooks.onInsights(event.insights);
          if (turn.agentRow) {
            const i = event.insights;
            writer.updateToolCall(turn.agentRow, {
              status: 'complete',
              durationMs: Math.round(i.durationMs),
              result: {
                tools: i.toolNames,
                tokens: i.inputTokens === undefined ? undefined : `${i.inputTokens} in / ${i.outputTokens ?? 0} out`,
                cost: i.costUsd === null ? undefined : `$${i.costUsd.toFixed(4)}`,
                model: i.modelDescription,
                approval: i.usedApproval || undefined,
                guardrails: i.guardrailFindings.length ? i.guardrailFindings : 'no findings'
              }
            });
            turn.agentRow = undefined;
          }
          break;
        case 'update': {
          const u = event.update;
          const p = u.payload;
          if (u.eventKind === 'text.delta' && typeof p.text === 'string' && p.text) {
            writer.appendResponseText(p.text);
            turn.sawText = true;
          } else if (u.eventKind === 'tool.call') {
            const id = String(p.toolCallId);
            turn.toolInputs.set(id, p.input ?? {});
            turn.toolStarted.set(id, Date.now());
            void writer.addToolCall(
              { toolCallId: id, server: turn.agent, tool: String(p.toolName), args: p.input },
              false
            );
          } else if (u.eventKind === 'tool.result') {
            const id = String(p.toolCallId);
            // The envelope without the injection shield's wrapper: readable data, not an escaped string.
            const envelope = parseEnvelope(p.text);
            const durationMs = Date.now() - (turn.toolStarted.get(id) ?? Date.now());
            writer.updateToolCall(
              id,
              p.failed
                ? { status: 'error', error: envelope?.error?.message ?? String(p.text ?? ''), durationMs }
                : { status: 'complete', result: envelope?.data ?? p.text, durationMs }
            );
            if (!p.failed) resultCard(writer, String(p.toolName), p.text, turn.toolInputs.get(id));
          }
          if (u.eventKind === 'run.completed' && !turn.sawText && turn.fallbackText) {
            // A run whose only change was refused or cancelled ends without a model reply: say why.
            writer.appendResponseText(turn.fallbackText);
            turn.sawText = true;
          }
          break;
        }
        default:
          break;
      }
    }
    return review;
  }
  /** Resolves when the card is answered, expires, or Stop is pressed. */
  function awaitCard(writer, review, signal) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(undefined), Math.max(0, review.expiresAt - Date.now()));
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          resolve(undefined);
        },
        { once: true }
      );
      void writer
        .showUi({ type: 'bank-review', title: 'Review', data: { review }, actions: cards.actionsFor(review) }, true)
        .then((r) => {
          clearTimeout(timer);
          resolve(r?.actionId);
        });
    });
  }
  async function respond(args) {
    const writer = args.responseWriter;
    if (!writer) return;
    const prompt = args.prompt ?? '';
    if (view?.activeConversationId) orchestrator.use(view.activeConversationId);
    activeMessage = args.messageId;
    const signal = startRun(args.messageId);
    hooks.summary.begin();
    hooks.onBusy?.(true);
    const turn = {
      failure: null,
      toolInputs: new Map(),
      toolStarted: new Map(),
      agent: '',
      sawText: false,
      fallbackText: ''
    };
    try {
      let events = orchestrator.send(prompt, signal);
      for (;;) {
        const review = await consume(events, writer, turn);
        syncHint();
        if (!review) break;
        const actionId = await awaitCard(writer, review, signal);
        const decision = await cards.decide(review, signal.aborted ? undefined : actionId);
        events = orchestrator.decide(review.toolCallId, decision, signal);
      }
    } catch (error) {
      if (!signal.aborted) turn.failure = classifyFailure(error instanceof Error ? error.message : String(error));
    } finally {
      if (turn.agentRow)
        writer.updateToolCall(turn.agentRow, {
          status: turn.failure ? 'error' : 'cancelled',
          error: turn.failure?.text
        });
      endRun(args.messageId);
      activeMessage = undefined;
      syncHint();
      hooks.onBusy?.(false);
      hooks.summary.finish(signal.aborted ? 'stopped' : turn.failure ? 'failed' : 'completed', turn.sawText);
    }
    if (turn.failure && !signal.aborted) {
      if (turn.failure.openSettings)
        notice(writer, { tone: 'error', text: turn.failure.text, actionLabel: 'Connect AI provider' });
      writer.failResponse(turn.failure.text);
      return;
    }
    writer.completeResponse({});
  }
  const componentOptions = {
    // One conversation only: no history list, no header, no model picker. Memory storage still keeps one thread per chat.
    showHeader: false,
    showConversationHistory: false,
    // Static suggestions on an empty chat (first load, New chat); the component hides them once a message is sent.
    promptSuggestions: [...EXAMPLE_PROMPTS],
    promptSuggestionsHeader: '',
    conversationStorage: 'Memory',
    conversationChanged: (e) => {
      if (!e.conversationId) return;
      if (e.action === 'deleted') orchestrator.forget(e.conversationId);
      else if (e.action === 'created' || e.action === 'selected') {
        stopRun(activeMessage);
        cards.clear();
        orchestrator.use(e.conversationId);
        syncHint();
      }
    },
    // No A2A in the AI SDK yet, so "Branch in new chat" has nothing to run.
    allowConversationBranching: false,
    bannerTemplate: banner,
    // The execution summary beside the chat says how long it took; the tool call shows in the response.
    showResponseMetrics: false,
    showDisclaimer: true,
    disclaimerContent: DISCLAIMER,
    enableAttachments: false,
    speechToTextSettings: { enable: false },
    uiTemplates: { ...results, 'bank-review': cards.render }
  };
  const chat = createChatView(host, {
    turns: [],
    placeholder: 'Ask a follow-up or run a new workflow…',
    componentOptions,
    respond,
    onStop: (id) => stopRun(id),
    onMount: (mounted) => {
      view = mounted;
    }
  });
  const onNoticeClick = (e) => {
    if (e.target?.closest('.bk-notice [data-action="settings"]')) hooks.openSettings();
  };
  host.addEventListener('click', onNoticeClick, true);
  // The first expand of a tool row has no body in the DOM yet, so the component re-renders the thread and its follow scroll jumps to
  // the end. Keep the reader where they were while the row opens.
  const keepScroll = (e) => {
    if (!e.target?.closest('[data-assist-action="toggle-part"]')) return;
    const viewport = host.querySelector('.e-assist-thread-viewport');
    if (!viewport) return;
    const top = viewport.scrollTop;
    const restore = () => {
      viewport.scrollTop = top;
    };
    requestAnimationFrame(() => {
      restore();
      requestAnimationFrame(restore);
    });
    setTimeout(restore, 120);
  };
  host.addEventListener('click', keepScroll, true);
  return {
    /** Sends a prompt as if the customer typed it. */
    run(prompt) {
      if (view && !view.isDestroyed) view.executePrompt(prompt);
    },
    /** Starts a clean conversation: the chat, the thread memory, the paused runs and any open card. */
    reset() {
      stopRun(activeMessage);
      cards.clear();
      orchestrator.clear();
      hooks.summary.reset();
      if (view && !view.isDestroyed) view.createConversation();
      syncHint();
    },
    stop: () => stopRun(activeMessage),
    destroy: () => {
      stopRun(activeMessage);
      disposeSurfaces();
      host.removeEventListener('click', onNoticeClick, true);
      host.removeEventListener('click', keepScroll, true);
      chat.destroy();
    }
  };
}
