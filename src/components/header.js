import { Button } from '@syncfusion/ej2-buttons';
import { DropDownButton } from '@syncfusion/ej2-splitbuttons';
import { createElement } from '../dom';
import { getConnection, isProxyReachable, onConnectionChange, ONLINE_DEMO } from '../sdk/model-mode';
import { onThemeChange, setTheme, themeChoice } from '../theme';
import { openAiSettings } from './ai-settings';
import { icon } from './icons';
const THEMES = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' }
];
/** Markup for a Syncfusion component's `content`: built from elements (text stays text), never from raw strings. */
const html = (...nodes) => nodes.map((n) => n.outerHTML).join('');
/** The Syncfusion AI SDK mark: a grid of navy squares with orange accents. Colours come from CSS so dark mode can lift the navy. */
function logo() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 320 320');
  svg.setAttribute('class', 'app-logo');
  svg.setAttribute('aria-hidden', 'true');
  const rect = (x, y, cls) => {
    const r = document.createElementNS(ns, 'rect');
    r.setAttribute('x', String(x));
    r.setAttribute('y', String(y));
    r.setAttribute('width', '70');
    r.setAttribute('height', '70');
    r.setAttribute('class', cls);
    svg.append(r);
  };
  for (const [x, y] of [
    [16, 58],
    [101, 58],
    [16, 143],
    [101, 143],
    [16, 228],
    [101, 228],
    [186, 228]
  ])
    rect(x, y, 'app-logo__navy');
  rect(186, 143, 'app-logo__orange');
  const tip = document.createElementNS(ns, 'polygon');
  tip.setAttribute('points', '248,20 303,67 256,121 202,74');
  tip.setAttribute('class', 'app-logo__orange');
  svg.append(tip);
  return svg;
}
export function createHeader() {
  const element = createElement('header', { className: 'app-header' });
  const brand = createElement('a', {
    className: 'app-header__brand',
    attrs: { href: '#/', 'aria-label': 'Syncfusion AI SDK JavaScript Samples, home' }
  });
  brand.append(logo(), createElement('span', { className: 'app-header__product', text: 'AI SDK JavaScript Samples' }));
  /* ----- Theme menu: a Syncfusion DropDownButton ----- */
  const themeButton = createElement('button', { attrs: { type: 'button', 'aria-label': 'Theme', title: 'Theme' } });
  const themeItems = () =>
    THEMES.map((t) => ({
      id: t.value,
      text: t.label
    }));
  const themeMenu = new DropDownButton({
    content: html(icon('contrast', 18), createElement('span', { className: 'app-header__label', text: 'Theme' })),
    enableHtmlSanitizer: false,
    cssClass: 'app-header__button app-theme-menu',
    items: themeItems(),
    beforeItemRender: (args) => {
      const selected = args.item.id === themeChoice();
      args.element.classList.toggle('is-selected', selected);
      args.element.setAttribute('aria-checked', String(selected));
      args.element.setAttribute('role', 'menuitemradio');
    },
    select: (args) => {
      if (args.item.id) setTheme(args.item.id);
    }
  });
  themeMenu.appendTo(themeButton);
  const paintTheme = () => {
    themeMenu.items = themeItems();
    themeMenu.dataBind();
  };
  /* ----- Provider button: a Syncfusion Button ----- */
  const providerEl = createElement('button', { attrs: { type: 'button' } });
  const provider = new Button({ cssClass: 'e-primary app-header__provider', enableHtmlSanitizer: false });
  provider.appendTo(providerEl);
  providerEl.addEventListener('click', () => void openAiSettings());
  // Online the provider is fixed: the header shows the connection status only, no button.
  const statusEl = createElement('span', { className: 'app-header__chip is-live', attrs: { role: 'status' } });
  const paintProvider = () => {
    const c = getConnection();
    const reachable = isProxyReachable();
    const online = ONLINE_DEMO;
    providerEl.style.display = online ? 'none' : '';
    statusEl.style.display = online ? '' : 'none';
    if (online) {
      statusEl.classList.toggle('is-live', c.connected);
      statusEl.replaceChildren(...(c.connected ? [icon('check', 16), `${c.provider} connected`] : [reachable ? 'Connecting…' : 'AI service unavailable']));
      return;
    }
    provider.disabled = !reachable;
    providerEl.title = reachable ? '' : 'Run the sample locally with npm run dev to connect a provider.';
    providerEl.classList.toggle('is-connected', c.connected);
    const label = c.connected ? `${c.provider} connected` : 'Connect AI provider';
    providerEl.setAttribute('aria-label', label);
    if (reachable) providerEl.title = label;
    provider.content = c.connected
      ? html(icon('check', 16), createElement('span', { text: `${c.provider} connected` }), icon('expand_more', 16))
      : html(icon('plug', 18), createElement('span', { text: 'Connect AI provider' }));
  };
  element.append(brand, themeButton, providerEl, statusEl);
  paintTheme();
  paintProvider();
  const offTheme = onThemeChange(paintTheme);
  const offMode = onConnectionChange(paintProvider);
  return {
    element,
    destroy: () => {
      offTheme();
      offMode();
      themeMenu.destroy();
      provider.destroy();
      element.remove();
    }
  };
}
