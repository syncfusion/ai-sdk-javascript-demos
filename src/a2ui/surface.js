import { GenerativeUIRendererPrimitive } from '@syncfusion/ej2-interactive-chat';
import { CATALOG_ID } from './messages';
const components = {};
/** Adds a component to the palette. Call it before the first surface that uses it. */
export function defineComponent(name, component) {
  components[name] = component;
}
const catalog = { id: CATALOG_ID, versions: ['1.0', '0.9.1'], components };
/**
 * Draws a surface into `host`. Returns a teardown. A surface that fails to render leaves `host` empty and reports the
 * error through `onError`, so a card never breaks the chat.
 */
export function renderSurface(host, messages, onError) {
  const view = new GenerativeUIRendererPrimitive(
    {
      payload: messages,
      // A payload the catalog rejects ends in Invalid or Error; a component that throws raises nodeError.
      renderStateChange: (args) => {
        if (args.state === 'Invalid' || args.state === 'Error') onError?.(new Error(`A2UI surface ${args.state}`));
      },
      nodeError: (args) => onError?.(args.error)
    },
    host
  );
  view.registerCatalog(catalog);
  return () => view.destroy();
}
const parked = new Map();
/**
 * Shows the surface for `key` in `live`. The component re-renders a card's template many times while a reply streams, and
 * each copy is a new element: drawing the surface into each one would build the chart (or the review card's timer and
 * inputs) again every time. So the surface is drawn once, off screen, and what it drew is moved into the newest copy.
 * A component marks itself finished with `data-bk-ready`.
 */
export function mountSurface(live, key, messages, onError) {
  const known = parked.get(key);
  if (known) {
    known.live = live;
    if (known.nodes) live.replaceChildren(...known.nodes);
    return;
  }
  const park = document.createElement('div');
  park.style.cssText = `position:fixed;left:-10000px;top:0;visibility:hidden;width:${live.clientWidth}px`;
  document.body.append(park);
  const entry = { stop: () => undefined, live };
  parked.set(key, entry);
  entry.stop = renderSurface(park, messages, (error) => {
    parked.delete(key);
    park.remove();
    (onError ?? ((e) => console.warn('A2UI surface failed:', e.message)))(error);
  });
  // The control may draw at once or a moment later, so look now and again on each change until it has.
  const place = () => {
    if (!park.querySelector('[data-bk-ready]')) return false;
    entry.nodes = [...park.childNodes];
    entry.live.replaceChildren(...entry.nodes);
    return true;
  };
  if (place()) return;
  const watch = new MutationObserver(() => {
    if (place()) watch.disconnect();
  });
  watch.observe(park, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-bk-ready'] });
}
/** What was drawn for `key`, as markup, for a card copy to show until its own surface is in place. */
export function surfaceStill(key) {
  return parked
    .get(key)
    ?.nodes?.map((node) => node.outerHTML)
    .join('');
}
/** A `<bk-a2ui-surface>` for the template to return, showing the last drawn still until the live surface is moved in. */
export function surfaceElement(key, messages) {
  const surface = document.createElement(SURFACE_TAG);
  surface.setAttribute('key', key);
  surface.setAttribute('messages', JSON.stringify(messages));
  const still = surfaceStill(key);
  if (still) surface.innerHTML = still;
  return surface;
}
/** Releases every surface (when the chat is torn down). */
export function disposeSurfaces() {
  for (const entry of parked.values()) {
    entry.stop();
    entry.nodes?.forEach((node) => node.remove());
  }
  parked.clear();
  document.querySelectorAll('body > div[style*="-10000px"]').forEach((node) => node.remove());
}
/**
 * `<bk-a2ui-surface key="..." messages="[...]">`: the card's A2UI surface as a custom element. The browser upgrades it
 * whenever the AI Assist View puts a copy of the card in the page (it re-parses the template's HTML on every re-render), so the
 * element mounts its own surface when it connects and no observer or per-card hydration step is needed.
 */
class A2uiSurfaceElement extends HTMLElement {
  connectedCallback() {
    const key = this.getAttribute('key');
    if (!key) return;
    try {
      mountSurface(this, key, JSON.parse(this.getAttribute('messages') ?? '[]'));
    } catch {
      this.replaceChildren();
    }
  }
}
export const SURFACE_TAG = 'bk-a2ui-surface';
if (!customElements.get(SURFACE_TAG)) customElements.define(SURFACE_TAG, A2uiSurfaceElement);
