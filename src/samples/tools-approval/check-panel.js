import { L10n } from '@syncfusion/ej2-base';
import { Button } from '@syncfusion/ej2-buttons';
import { ApprovalCardPrimitive, ToolCallPrimitive } from '@syncfusion/ej2-interactive-chat';
import { createSpinner, showSpinner } from '@syncfusion/ej2-popups';
import { icon } from '../../components/icons';
import { createPromptChips } from '../../components/prompt-chips';
import { createRunActions } from '../../components/run-actions';
import { createElement } from '../../dom';
import { writeRoute } from '../../router';
import { takeModelError } from '../../sdk/model-mode';
import { consumeRun } from '../../sdk/run-events';
import { policyOf } from './authorization';
/** This sample's approval card says Decline everywhere the card's default text says reject. */
L10n.load({
  'en-US': {
    approvalcard: {
      reject: 'Decline',
      confirmReject: 'Confirm Decline',
      reasonLabel: 'Reason for declining',
      reasonRequired: 'Enter a reason to decline.',
      rejected: 'Declined',
      rejectedReason: 'Declined: {0}'
    }
  }
});
const NOT_DONE = {
  process_order_refund: 'No refund was issued.',
  update_shipping_address: 'The address was not changed.'
};
/**
 * Runs `prompt` and reports each step to `ui`. The approval pauses the run: the SDK has already checked the arguments
 * and the policy (scope, tenant) when `approval.requested` arrives, and the handler runs only after the resume.
 */
export async function runCheck(runtime, prompt, signal, ui) {
  const outcomes = [];
  const reported = new Set();
  const seen = new Map();
  const decisions = new Map();
  let answer = '';
  let handlersSeen = runtime.log.invoked.length;
  const report = (toolCallId, outcome) => {
    if (reported.has(toolCallId)) return;
    reported.add(toolCallId);
    outcomes.push(outcome);
    ui.outcome(outcome);
  };
  const declinedText = (toolName, kind) =>
    `${kind === 'declined' ? 'Declined' : 'Stopped'}. ${NOT_DONE[toolName] ?? 'The tool did not run.'}`;
  ui.status('Checking permissions…');
  try {
    const record = await consumeRun(
      runtime.runner.runStreaming(prompt, { abortSignal: signal }),
      (runId, id, ok, extra) =>
        runtime.runner.resumeStreaming(runId, id, ok, { ...extra, approverIdentity: runtime.identity }),
      {
        onToolCall: (c) => {
          seen.set(c.toolCallId, c.toolName);
          ui.status('Evaluating scopes…');
        },
        onApproval: async (pending) => {
          runtime.ledger.open(pending);
          ui.status('Awaiting approval…');
          const decision = await ui.ask(
            { toolName: pending.toolName, policy: policyOf(pending.toolName), args: pending.input },
            signal
          );
          // One decision per pause: the ledger refuses a second settle of the same pause.
          const settled = runtime.ledger.settle(pending, runtime.identity, decision === 'approved');
          decisions.set(
            pending.toolCallId,
            settled.approved ? 'approved' : decision === 'approved' ? 'declined' : decision
          );
          ui.status(settled.approved ? 'Running the tool…' : 'Stopping, nothing was changed…');
          return settled.approved
            ? { approved: true }
            : {
                approved: false,
                denialReason: decision === 'cancelled' ? 'Stopped by the reviewer.' : 'Declined by the reviewer.'
              };
        },
        onToolResult: (r) => {
          const reason = runtime.reasons.get(r.toolCallId);
          const decision = decisions.get(r.toolCallId);
          const handlerRan = runtime.log.invoked.length > handlersSeen;
          handlersSeen = runtime.log.invoked.length;
          if (reason) report(r.toolCallId, { kind: 'blocked', toolName: r.toolName, text: reason });
          else if (decision === 'declined' || decision === 'cancelled')
            report(r.toolCallId, { kind: decision, toolName: r.toolName, text: declinedText(r.toolName, decision) });
          else if (!r.failed) report(r.toolCallId, { kind: 'ran', toolName: r.toolName, text: r.text });
          else report(r.toolCallId, { kind: handlerRan ? 'failed' : 'invalid', toolName: r.toolName, text: r.text });
        },
        onText: (t) => {
          answer += t;
          ui.answer(t);
        }
      }
    );
    // The SDK may skip the result event of a call it did not run; the decision and the reason are still known.
    for (const [id, toolName] of seen) {
      const reason = runtime.reasons.get(id);
      const decision = decisions.get(id);
      if (reason) report(id, { kind: 'blocked', toolName, text: reason });
      else if (decision === 'declined' || decision === 'cancelled')
        report(id, { kind: decision, toolName, text: declinedText(toolName, decision) });
    }
    return { outcomes, answer, record, stopped: signal.aborted };
  } catch (error) {
    if (signal.aborted) return { outcomes, answer, stopped: true };
    throw error;
  }
}
/** The request as the user would say it, shown as their message. */
const requestText = (prompt) => EXAMPLES.find((e) => e.prompt === prompt)?.label.replace(/ \u2013 .*$/, '') ?? prompt;
export const EXAMPLES = [
  {
    id: 'refund',
    label: 'Refund $45 on ORD-88421 \u2013 asks for approval',
    prompt: 'Issue a $45.00 refund for order #ORD-88421 and notify the billing channel.'
  },
  {
    id: 'invalid',
    label: 'Refund $900 \u2013 rejected as invalid',
    prompt: 'Issue a $900.00 refund for order #ORD-88421 and notify the billing channel.'
  },
  {
    id: 'scope',
    label: 'Refund without scope \u2013 blocked by policy (set in Settings)',
    prompt: 'Issue a $45.00 refund for order #ORD-88421 and notify the billing channel.'
  },
  {
    id: 'address',
    label: 'Change delivery address for #84920 \u2013 asks for approval',
    prompt: 'Change the delivery address for order #84920 to 742 Evergreen Terrace, Portland, OR 97201'
  },
  { id: 'lookup', label: 'Look up order #84920 \u2013 runs without approval', prompt: 'Look up order #84920' },
  { id: 'tenant', label: 'Look up order #55120 \u2013 another tenant', prompt: 'Look up order #55120' }
];
/** The prompt chips, in order: two gated writes that pause for approval, and one read-only lookup that runs without a card. */
export const CHIP_EXAMPLE_IDS = ['refund', 'address', 'lookup'];
export const CHIP_LABELS = {
  refund: 'Refund $45 on ORD-88421 \u2013 asks for approval',
  address: 'Change address for #84920 \u2013 asks for approval',
  lookup: 'Look up order #84920 \u2013 runs without approval'
};
/** A Syncfusion Button on an element whose icon and label are already in place. */
const syncButton = (b, cssClass = '') => {
  new Button({ cssClass }).appendTo(b);
  return b;
};
const OUTCOME_VIEW = {
  ran: { badge: 'Approved & Executed', tone: 'success', icon: 'check', title: 'Tool executed successfully' },
  declined: { badge: 'Declined', tone: 'error', icon: 'close', title: 'Execution halted' },
  cancelled: { badge: 'Cancelled', tone: 'error', icon: 'stop', title: 'Run stopped' },
  blocked: { badge: 'Blocked by policy', tone: 'error', icon: 'warning', title: 'Not authorized' },
  invalid: {
    badge: 'Rejected: arguments invalid',
    tone: 'error',
    icon: 'warning',
    title: 'Rejected before the policy check'
  },
  failed: { badge: 'Tool failed', tone: 'error', icon: 'warning', title: 'The tool reported a failure' }
};
const parseJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};
/** Prompt chips, approval card and result for the Tool calling sample. Plain DOM, built with `textContent` only. */
export function createCheckPanel(getRuntime) {
  const root = createElement('div', { className: 'ta' });
  const live = createElement('p', { className: 'wf-sr-only', attrs: { role: 'status', 'aria-live': 'polite' } });
  // Prompt chips: the only way to start a check. Stop shows only while one is running.
  const chips = createPromptChips({
    label: 'Example prompts',
    chips: CHIP_EXAMPLE_IDS.map((id) => {
      const example = EXAMPLES.find((e) => e.id === id);
      return { id, label: CHIP_LABELS[id] ?? example.label, prompt: example.prompt };
    }),
    className: 'ta-chips',
    onSelect: (chip) => start(chip.prompt)
  });
  const { element: actions, stop: run, again, clear } = createRunActions('ta');
  const head = createElement('div', { className: 'ta-prompt' });
  const headRow = createElement('div', { className: 'ta-prompt__head' });
  headRow.append(createElement('p', { className: 'ta-label', text: 'Select a request' }), actions);
  head.append(headRow, chips.element);
  // The conversation: the request on the right, the assistant on the left (status, one approval card, then the result).
  const thread = createElement('div', { className: 'ta-thread', attrs: { hidden: '', 'aria-label': 'Conversation' } });
  const progress = createElement('p', { className: 'ta-progress', attrs: { hidden: '' } });
  const cardHost = createElement('div', { className: 'ta-card-host' });
  const resultHost = createElement('section', {
    className: 'ta-result',
    attrs: { hidden: '', 'aria-label': 'Result' }
  });
  root.append(live, head, thread);
  const announce = (text) => {
    live.textContent = text;
  };
  let approvalShown = false;
  let ranText = '';
  /* Approval card: the ApprovalCard primitive owns the buttons, the pending state and the resolved state. */
  const ask = (request, signal) =>
    new Promise((resolve) => {
      cardHost.replaceChildren();
      // The card joins the results where it was asked: what already ran stays above it, what follows goes below.
      resultHost.hidden = false;
      resultHost.append(cardHost);
      answerEl = undefined;
      approvalShown = true;
      const host = createElement('div', { className: 'ta-card', attrs: { 'data-state': 'pending' } });
      cardHost.append(host);
      let done = false;
      let card;
      const settle = (decision) => {
        if (done) return;
        done = true;
        signal.removeEventListener('abort', onAbort);
        host.dataset.state = decision;
        card.state = decision === 'approved' ? 'Approved' : decision === 'declined' ? 'Rejected' : 'Cancelled';
        const label = decision === 'approved' ? 'Approved' : decision === 'declined' ? 'Declined' : 'Cancelled';
        announce(`${request.toolName}: ${label}.`);
        resolve(decision);
      };
      card = new ApprovalCardPrimitive({
        title: `Tool: ${request.toolName}`,
        subtitle: `Permission policy: ${request.policy.label}${request.policy.scope ? ` (${request.policy.scope} scope)` : ''}`,
        risk: 'High',
        reason: 'SDK paused execution before invoking the tool handler.',
        args: request.args,
        editMode: 'None',
        requireRejectReason: false,
        approveText: 'Approve',
        rejectText: 'Decline',
        decision: (e) => settle(e.decision === 'Reject' ? 'declined' : 'approved')
      });
      card.appendTo(host);
      host.querySelector('.e-approvalcard-approve')?.focus({ preventScroll: true });
      const onAbort = () => settle('cancelled');
      signal.addEventListener('abort', onAbort);
      announce(`Approval needed for ${request.toolName}. ${request.policy.label}.`);
    });
  /* Result */
  let answerEl;
  const clearResult = () => {
    resultHost.replaceChildren();
    resultHost.hidden = true;
    answerEl = undefined;
  };
  const addBlock = (node) => {
    resultHost.hidden = false;
    resultHost.insertBefore(node, answerEl ?? null);
    node.scrollIntoView?.({ block: 'nearest' });
  };
  let lastPrompt = '';
  const rerunButton = () => {
    const again = syncButton(createElement('button', { text: 'Run check again', attrs: { type: 'button' } }));
    again.addEventListener('click', () => start(lastPrompt));
    return again;
  };
  const showMessage = (text) => {
    addBlock(createElement('p', { className: 'ta-message', text }));
  };
  const showOutcome = (o) => {
    const view = OUTCOME_VIEW[o.kind];
    // The approval card already shows Approved, Declined or Cancelled: no second card. The result is told in plain text.
    if (approvalShown && (o.kind === 'ran' || o.kind === 'declined' || o.kind === 'cancelled')) {
      if (o.kind === 'ran') ranText = o.text;
      else showMessage(o.text);
      announce(`${view.badge}.`);
      return;
    }
    const block = createElement('div', { className: 'ta-outcome', attrs: { 'data-tone': view.tone } });
    const host = createElement('div');
    block.append(host);
    const text =
      o.kind === 'blocked'
        ? `Blocked by policy: ${o.text}`
        : o.kind === 'invalid'
          ? `Rejected: invalid arguments. ${o.text}`
          : o.text;
    const base = {
      toolName: o.toolName,
      title: `${view.title}: ${o.toolName}`,
      expanded: true,
      showApproval: false,
      showInput: false,
      allowRetry: false,
      allowCancel: false
    };
    const call =
      o.kind === 'ran'
        ? new ToolCallPrimitive({ ...base, status: 'Completed', output: parseJson(o.text) })
        : o.kind === 'declined'
          ? new ToolCallPrimitive({
              ...base,
              showApproval: true,
              status: 'Denied',
              approval: { approved: false, message: text, reason: text },
              resultSummary: text,
              errorText: text
            })
          : o.kind === 'cancelled'
            ? new ToolCallPrimitive({ ...base, status: 'Cancelled', resultSummary: text, errorText: text })
            : new ToolCallPrimitive({ ...base, status: 'Error', errorText: text });
    call.appendTo(host);
    if (o.kind !== 'ran') {
      const actions = createElement('div', { className: 'ta-outcome__actions' });
      if (o.kind === 'blocked') {
        const options = syncButton(createElement('button', { text: 'Open Settings', attrs: { type: 'button' } }));
        options.addEventListener('click', () => writeRoute('tools-approval', 'options'));
        actions.append(options);
      }
      actions.append(rerunButton());
      block.append(actions);
    }
    addBlock(block);
    announce(`${view.badge}. ${o.kind === 'ran' ? 'The tool ran.' : o.text}`);
  };
  const showAnswer = (delta) => {
    if (!answerEl) {
      answerEl = createElement('p', { className: 'ta-answer' });
      resultHost.hidden = false;
      resultHost.append(answerEl);
    }
    answerEl.textContent = (answerEl.textContent ?? '') + delta;
  };
  /* Run control */
  let controller;
  const setRunning = (running) => {
    run.setAttribute('aria-busy', String(running));
    run.hidden = !running;
    chips.setEnabled(!running);
    again.hidden = running || !lastPrompt;
    clear.hidden = running || !lastPrompt;
    progress.hidden = !running;
    if (!running) progress.textContent = '';
  };
  const setProgress = (text) => {
    const spinner = createElement('span', { className: 'ta-spinner', attrs: { 'aria-hidden': 'true' } });
    progress.replaceChildren(spinner, text);
    createSpinner({ target: spinner, width: 16 });
    showSpinner(spinner);
    announce(text);
  };
  function start(text) {
    if (controller || !text) return;
    lastPrompt = text;
    const ctl = (controller = new AbortController());
    cardHost.replaceChildren();
    clearResult();
    approvalShown = false;
    ranText = '';
    const user = createElement('div', { className: 'ta-user' });
    user.append(createElement('p', { className: 'ta-user__text', text: requestText(text) }));
    const assistant = createElement('div', { className: 'ta-assistant' });
    assistant.append(progress, cardHost, resultHost);
    thread.replaceChildren(user, assistant);
    thread.hidden = false;
    chips.select(CHIP_EXAMPLE_IDS.find((id) => EXAMPLES.find((e) => e.id === id)?.prompt === text));
    setRunning(true);
    void runCheck(getRuntime(), text, ctl.signal, {
      status: setProgress,
      ask,
      outcome: showOutcome,
      answer: showAnswer
    })
      .then((result) => {
        if (result.stopped && !result.outcomes.length) announce('Run stopped.');
        if (ranText && !result.answer) showMessage(ranText);
      })
      .catch((error) => {
        const message = takeModelError() || (error instanceof Error ? error.message : String(error));
        const block = createElement('div', { className: 'ta-outcome', attrs: { 'data-tone': 'error', role: 'alert' } });
        const badge = createElement('span', { className: 'ta-badge', attrs: { 'data-tone': 'error' } });
        badge.append(icon('warning', 16), 'Run failed');
        block.append(badge, createElement('p', { className: 'ta-outcome__text', text: message }));
        block.append(rerunButton());
        addBlock(block);
      })
      .finally(() => {
        controller = undefined;
        setRunning(false);
      });
  }
  const stop = () => controller?.abort();
  run.addEventListener('click', stop);
  again.addEventListener('click', () => start(lastPrompt));
  clear.addEventListener('click', () => {
    if (controller) return;
    thread.replaceChildren();
    thread.hidden = true;
    lastPrompt = '';
    chips.select(undefined);
    again.hidden = true;
    clear.hidden = true;
    announce('Conversation cleared.');
  });
  setRunning(false);
  return {
    element: root,
    stop,
    destroy: () => {
      stop();
      chips.destroy();
      root.remove();
    }
  };
}
