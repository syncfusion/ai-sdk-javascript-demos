import { createCatalog } from './components/catalog';
import { createHeader } from './components/header';
import { icon } from './components/icons';
import { createSampleNav } from './components/sample-nav';
import { createSamplePage } from './components/sample-page';
import { createElement } from './dom';
import { isTab, normalizeTab, replaceRoute, startRouter } from './router';
import { findSample } from './samples';
import { ONLINE_DEMO, refreshConnection } from './sdk/model-mode';
const TITLE = 'Syncfusion AI SDK JavaScript Samples';
const TAB_TITLES = {
  app: 'App',
  demo: 'Demo',
  code: 'Code',
  api: 'API',
  options: 'Settings',
  timeline: 'Run timeline'
};
/** Header, then either the catalog (`#/`) or one sample with its navigation, then the footer. */
export function App(root) {
  const shell = createElement('div', { className: 'app' });
  const header = createHeader();
  const main = createElement('main', { className: 'app-main', id: 'app-main' });
  const footer = createElement('footer', { className: 'app-footer' });
  footer.append(
    createElement('p', {
      text: ONLINE_DEMO
        ? 'Samples are for demonstration purposes. AI-generated output may be inaccurate. Prompts are sent to a shared demo AI service, with a daily usage limit for each visitor.'
        : 'Samples are for demonstration purposes. AI-generated output may be inaccurate. Prompts are sent to your connected AI provider and may incur provider charges.'
    }),
    createElement('p', { className: 'app-footer__legal' })
  );
  const legal = footer.querySelector('.app-footer__legal');
  legal.append(createElement('span', { text: '© 2026 Syncfusion, Inc. All Rights Reserved.' }));
  for (const [text, href] of [
    ['Privacy Policy', 'https://www.syncfusion.com/legal/privacy-policy/'],
    ['Cookie Policy', 'https://www.syncfusion.com/legal/cookie-policy/']
  ]) {
    legal.append(createElement('a', { text, attrs: { href, target: '_blank', rel: 'noopener noreferrer' } }));
  }
  shell.append(header.element, main, footer);
  root.replaceChildren(shell);
  // Ask the server once at start which provider is connected; a failure means there is no server, so no sample can run.
  void refreshConnection();
  const nav = createSampleNav(() => setDrawer(false));
  const backdrop = createElement('div', { className: 'sample-nav-backdrop' });
  backdrop.addEventListener('click', () => setDrawer(false));
  const switcher = createElement('button', {
    className: 'e-btn sample-switch',
    attrs: {
      type: 'button',
      'aria-label': 'Switch sample',
      title: 'Switch sample',
      'aria-controls': 'sample-nav',
      'aria-expanded': 'false'
    }
  });
  switcher.append(icon('menu', 18), createElement('span', { text: 'Switch sample' }));
  const setDrawer = (open) => {
    nav.setOpen(open);
    backdrop.classList.toggle('is-shown', open);
    switcher.setAttribute('aria-expanded', String(open));
  };
  switcher.addEventListener('click', () => setDrawer(!nav.isOpen()));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.isOpen()) {
      setDrawer(false);
      switcher.focus();
    }
  });
  const sampleArea = createElement('div', { className: 'sample-layout' });
  const pageHost = createElement('div', { className: 'sample-main' });
  pageHost.append(switcher);
  sampleArea.append(nav.element, backdrop, pageHost);
  const catalog = createCatalog();
  // The previously rendered sample is torn down before the next one mounts, so switching samples
  // (or going back to the catalog) does not leave an AI Assist View instance behind.
  let currentPage;
  const dropPage = () => {
    currentPage?.destroy();
    currentPage?.element.remove();
    currentPage = undefined;
  };
  startRouter((route) => {
    // `#/` and any unknown sample id show the catalog.
    const sample = route.sampleId ? findSample(route.sampleId) : undefined;
    if (!sample) {
      if (route.sampleId) history.replaceState(null, '', '#/');
      dropPage();
      main.replaceChildren(catalog);
      document.title = `AI SDK Samples | ${TITLE}`;
      return;
    }
    const wanted = normalizeTab(route.tab);
    const tab = isTab(wanted) ? wanted : 'demo';
    // `source` is the old name of Code View. Only the App tab has pages below it (`#/ai-workflow/app/send`); anywhere else a trailing segment means nothing.
    const sub = tab === 'app' ? route.sub : '';
    if (tab !== route.tab || route.sub !== sub) replaceRoute(sample.id, tab, sub);
    // Switching tabs keeps the page (and its conversation); only a new sample rebuilds it.
    if (currentPage?.sampleId !== sample.id) {
      dropPage();
      currentPage = createSamplePage(sample);
      pageHost.append(currentPage.element);
    }
    // Only the page is replaced when the sample changes; the nav stays in place, so nothing around it redraws.
    if (!sampleArea.isConnected) main.replaceChildren(sampleArea);
    nav.setActive(sample.id);
    setDrawer(false);
    currentPage.show(tab, sub);
    document.title = `${sample.title} — ${tab === 'demo' && sample.id === 'ai-workflow' ? 'Assistant' : TAB_TITLES[tab]} | ${TITLE}`;
  });
}
