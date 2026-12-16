import { AgentTracePrimitive } from '@syncfusion/ej2-interactive-chat';
import { createRunTrace } from '../ai/run-trace';
import { h } from './dom';
import { createHowItWorks } from './how-it-works';
export function createRunTracePanel() {
  const trace = createRunTrace();
  const root = h('section', 'wf-trace', null, { 'aria-label': 'Run timeline' });
  const head = h('div', 'wf-trace__head');
  head.append(
    h('h2', 'wf-trace__title', 'Run timeline'),
    h('p', 'wf-trace__hint', 'Each step the SDK took for your latest prompt, in order. Click a row for its details.')
  );
  const empty = h('p', 'wf-trace__empty', 'Send a prompt to see its timeline.');
  const host = h('div', 'wf-trace__body');
  const primitive = new AgentTracePrimitive({
    showHeader: false,
    showToolbar: false,
    showTimeline: true,
    showTokens: true,
    showCost: true,
    expanded: true,
    spans: []
  });
  primitive.appendTo(host);
  root.append(head, empty, host, createHowItWorks());
  host.hidden = true;
  let frame = 0;
  const paint = () => {
    frame = 0;
    const spans = trace.spans();
    host.hidden = spans.length === 0;
    empty.hidden = spans.length > 0;
    primitive.spans = spans;
  };
  // Events arrive in bursts (text deltas); one repaint per frame is enough.
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(paint);
  };
  return {
    element: root,
    begin: () => {
      trace.begin();
      schedule();
    },
    event: (e) => {
      trace.add(e);
      schedule();
    },
    finish: (status) => {
      trace.finish(status);
      schedule();
    },
    reset: () => {
      trace.reset();
      schedule();
    },
    destroy: () => {
      cancelAnimationFrame(frame);
      primitive.destroy();
      root.remove();
    }
  };
}
