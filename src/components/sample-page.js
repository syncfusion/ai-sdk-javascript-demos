import { Tab } from '@syncfusion/ej2-navigations';
import { createChatView } from '../chat/chat-view';
import { createElement } from '../dom';
import { TABS, writeRoute } from '../router';
import { captureScroll } from '../samples/generation/generation';
import { getConnection, isConnectionChecked, isProxyReachable, ONLINE_DEMO, onConnectionChange } from '../sdk/model-mode';
import { openAiSettings } from './ai-settings';
import { icon } from './icons';
import { renderOptions } from './options';
import { createSampleSidebar } from './sample-sidebar';
import { loadSampleSource, renderApiPanel, renderSourcePanel } from './sample-tabs';
const TAB_LABELS = {
  app: 'App',
  demo: 'Demo',
  code: 'Code',
  api: 'API',
  options: 'Settings',
  timeline: 'Run timeline'
};
/**
 * Renders one sample: page header (title, description, view switch) and the native AI Assist View conversation region. */
export function createSamplePage(sample) {
  const page = createElement('section', {
    className: 'sample-page',
    attrs: { 'data-sample': sample.id }
  });
  const header = createElement('header', { className: 'sample-page__header' });
  const titleRow = createElement('div', { className: 'sample-page__title-row' });
  const toolbar = createElement('div', { className: 'sample-page__toolbar' });
  titleRow.append(createElement('h1', { className: 'sample-page__title', text: sample.title }));
  header.append(titleRow, createElement('p', { className: 'sample-page__description', text: sample.description }));
  const content = createElement('div', {
    className: 'sample-page__content',
    id: `sample-content-${sample.id}`
  });
  // Demo / Code / API / Settings as underline tabs. The demo panel is only hidden on a tab switch, so the conversation survives it.
  const tabBar = createElement('div', { attrs: { 'aria-label': `${sample.title} views` } });
  const labels = { ...TAB_LABELS };
  const panels = {
    app: createElement('div', {
      className: 'sample-page__panel sample-page__panel--app',
      id: `sample-app-${sample.id}`
    }),
    demo: content,
    code: createElement('div', { className: 'sample-page__panel', id: `sample-source-${sample.id}` }),
    api: createElement('div', { className: 'sample-page__panel', id: `sample-api-${sample.id}` }),
    options: createElement('div', {
      className: 'sample-page__panel sample-page__panel--padded',
      id: `sample-options-${sample.id}`
    }),
    timeline: createElement('div', {
      className: 'sample-page__panel sample-page__panel--padded',
      id: `sample-timeline-${sample.id}`
    })
  };
  for (const tab of TABS) {
    panels[tab].setAttribute('role', 'tabpanel');
  }
  // Tab order on this page; a sample's app tab goes first and its extra tab joins after the demo.
  const tabs = TABS.filter((t) => t !== 'timeline' && t !== 'app');
  let activeTab = 'demo';
  let currentSub = '';
  let source;
  const fillPanel = (tab) => {
    if (panels[tab].childElementCount) return;
    panels[tab].append(createElement('p', { className: 'pg-empty', text: 'Loading…' }));
    source ??= loadSampleSource(sample.folder ?? sample.id);
    void source.then((files) =>
      panels[tab].replaceChildren(tab === 'code' ? renderSourcePanel(files) : renderApiPanel(files))
    );
  };
  toolbar.append(tabBar);
  header.append(toolbar);
  // Every sample runs against a live AI provider: say so, with a way to connect, until one is.
  const connectNotice = createElement('div', { className: 'sample-connect', attrs: { role: 'status' } });
  const connectText = createElement('span', { className: 'sample-connect__text' });
  const connectButton = createElement('button', {
    className: 'e-btn e-primary e-small',
    text: 'Connect AI provider',
    attrs: { type: 'button' }
  });
  connectButton.addEventListener('click', () => void openAiSettings());
  connectNotice.append(connectText, connectButton);
  const paintConnect = () => {
    const reachable = isProxyReachable();
    connectNotice.hidden = !isConnectionChecked() || getConnection().connected;
    connectText.textContent = reachable
      ? 'Connect an AI provider to run this sample.'
      : ONLINE_DEMO
        ? 'The AI demo service is not reachable right now. Please try again in a moment.'
        : 'The AI proxy is not reachable. Start the sample with npm run dev, or with node server.mjs from the release folder, instead of opening the HTML file directly.';
    connectButton.hidden = !reachable;
  };
  paintConnect();
  const offConnect = onConnectionChange(paintConnect);
  page.append(header, connectNotice, panels.app, content, panels.code, panels.api, panels.options, panels.timeline);
  const scripted = sample.chat.create();
  const chatHost = createElement('div', { className: 'sample-page__chat' });
  if (scripted.infoCards?.length) chatHost.append(...scripted.infoCards);
  content.append(chatHost);
  let view;
  const restoreScroll = captureScroll();
  const teardownDemo = scripted.mountDemo?.(chatHost);
  const chat = teardownDemo
    ? undefined
    : createChatView(chatHost, {
        turns: scripted.turns,
        models: scripted.models,
        placeholder: sample.chat.placeholder,
        suggestions: sample.chat.suggestions,
        suggestionsHeader: sample.chat.suggestionsHeader,
        componentOptions: scripted.componentOptions,
        onStop: scripted.onStop,
        respond: (args) => (view ? scripted.respond(args, view) : undefined),
        onMount: (mounted) => {
          view = mounted;
          scripted.onMount?.(mounted);
        }
      });
  // A sample may add view tabs: an app tab before the demo and one more after it (All functionalities: App, Run timeline).
  if (scripted.demoLabel) labels.demo = scripted.demoLabel;
  if (scripted.extraTab) {
    panels.timeline.append(scripted.extraTab.element);
    labels.timeline = scripted.extraTab.label;
    tabs.splice(1, 0, 'timeline');
  }
  if (scripted.appTab) {
    panels.app.append(scripted.appTab.element);
    labels.app = scripted.appTab.label;
    tabs.unshift('app');
  }
  for (const tab of TABS) panels[tab].setAttribute('aria-label', labels[tab]);
  // The Syncfusion Tab draws the headers only; the panels stay where they are (hidden on a switch) so the demo keeps its conversation.
  const tabControl = new Tab({
    items: tabs.map((tab) => ({
      header: { text: labels[tab] },
      content: '',
      cssClass: tab === 'options' ? 'sample-tab--options' : ''
    })),
    selectedItem: tabs.indexOf('demo'),
    headerPlacement: 'Top',
    animation: { previous: { effect: 'None' }, next: { effect: 'None' } },
    cssClass: 'sample-tabs',
    selected: (args) => {
      const tab = tabs[args.selectedIndex ?? 0];
      if (tab !== activeTab) writeRoute(sample.id, tab, tab === 'demo' ? currentSub : '');
    }
  });
  tabControl.appendTo(tabBar);
  // Settings tab: the sample's own fields, or a plain note when it has none.
  const optionsView = scripted.options ? renderOptions(scripted.options) : undefined;
  const optionsContent =
    optionsView?.element ?? createElement('p', { className: 'pg-empty', text: 'This sample has no settings yet.' });
  // Desktop: Settings is a button at the right end of the tab row that opens an overlay, closed by a click outside or Escape.
  // Narrow screens keep Settings as a normal tab. The same content moves between the two places when the width changes.
  const desktop = window.matchMedia('(min-width: 901px)');
  const optionsButton = createElement('button', {
    className: 'sample-options-btn',
    attrs: { type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }
  });
  optionsButton.append(icon('settings', 18), 'Settings', icon('expand_more', 16));
  const overlay = createElement('div', {
    className: 'sample-options-overlay',
    attrs: { role: 'dialog', 'aria-label': 'Settings' }
  });
  overlay.hidden = true;
  overlay.append(createElement('h2', { className: 'sample-options-overlay__title', text: 'Settings' }));
  toolbar.append(optionsButton, overlay);
  const onOutside = (event) => {
    const target = event.target;
    // A dropdown list inside the form opens its list in a popup attached to the page body; that is not an outside click.
    if (
      target instanceof Element &&
      (overlay.contains(target) || optionsButton.contains(target) || target.closest('.e-popup, .e-dialog'))
    )
      return;
    setOverlay(false);
  };
  const onApplied = () => {
    setOverlay(false);
    optionsButton.focus();
  };
  const onKey = (event) => {
    if (event.key === 'Escape') {
      setOverlay(false);
      optionsButton.focus();
    }
  };
  function setOverlay(open) {
    if (open === !overlay.hidden) return;
    overlay.hidden = !open;
    optionsButton.setAttribute('aria-expanded', String(open));
    if (open) {
      document.addEventListener('pointerdown', onOutside, true);
      document.addEventListener('keydown', onKey);
      document.addEventListener('sample-options-applied', onApplied);
    } else {
      document.removeEventListener('pointerdown', onOutside, true);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('sample-options-applied', onApplied);
    }
  }
  optionsButton.addEventListener('click', () => setOverlay(overlay.hidden));
  const placeOptions = () => {
    (desktop.matches ? overlay : panels.options).append(optionsContent);
    if (!desktop.matches) setOverlay(false);
    else if (activeTab === 'options') writeRoute(sample.id, 'demo', currentSub);
  };
  desktop.addEventListener('change', placeOptions);
  placeOptions();
  // The component focuses its prompt box while mounting, which scrolls the page. Keep the initial position.
  restoreScroll();
  requestAnimationFrame(() => {
    restoreScroll();
    if (!document.querySelector('.app-main')?.scrollTop && window.scrollY) window.scrollTo(0, 0);
  });
  // Sections are read after `mountDemo`, because AI Workflow builds its settings and diagnostics there.
  let sidebar;
  if (scripted.sidebar?.length) {
    content.classList.add('has-sidebar');
    sidebar = createSampleSidebar(scripted.sidebar, content);
    content.append(sidebar.element);
    toolbar.prepend(sidebar.toggleButton);
  }
  return {
    sampleId: sample.id,
    element: page,
    show: (tab, sub) => {
      if ((tab === 'timeline' && !scripted.extraTab) || (tab === 'app' && !scripted.appTab)) tab = 'demo';
      // On desktop the settings route opens the overlay on top of the tab already showing.
      const opensOverlay = tab === 'options' && desktop.matches;
      if (opensOverlay) tab = activeTab === 'options' ? 'demo' : activeTab;
      setOverlay(opensOverlay);
      activeTab = tab;
      if (tabControl.selectedItem !== tabs.indexOf(tab)) tabControl.selectedItem = tabs.indexOf(tab);
      for (const t of TABS) panels[t].hidden = t !== tab;
      if (sidebar) sidebar.toggleButton.hidden = tab !== 'demo';
      if (tab === 'demo') {
        currentSub = sub;
        scripted.onRoute?.(sub);
      } else if (tab === 'app') {
        scripted.onAppRoute?.(sub);
      } else if (tab === 'code' || tab === 'api') {
        fillPanel(tab);
      }
    },
    destroy: () => {
      offConnect();
      setOverlay(false);
      desktop.removeEventListener('change', placeOptions);
      tabControl.destroy();
      optionsView?.destroy();
      sidebar?.destroy();
      scripted.onDestroy?.();
      teardownDemo?.();
      chat?.destroy();
    }
  };
}
