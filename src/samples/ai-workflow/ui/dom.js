/** Builds an element with text content only: bank and model data are never parsed as markup. */
export function h(tag, className = '', text, attrs = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}
export function button(label, className, onClick, attrs = {}) {
  const b = h('button', className, label, { type: 'button', ...attrs });
  if (onClick) b.addEventListener('click', onClick);
  return b;
}
/** A button the AI Assist View answers: it settles the `showUi` promise with this action id. */
export function uiAction(id, label, primary = false) {
  return button(label, primary ? 'e-btn e-primary' : 'e-btn e-outline', undefined, {
    'data-assist-action': 'ui-action',
    'data-action': id
  });
}
/** A titled block of rows, or a muted line when there are none. */
export function section(title, rows, empty, note) {
  const box = h('section', 'bk-diag__section');
  box.append(h('h3', '', title));
  if (note) box.append(h('p', 'bk-diag__note', note));
  if (rows.length) {
    const list = h('ul', 'bk-diag__list');
    rows.forEach((r) => {
      const li = h('li', 'bk-diag__row');
      li.append(r);
      list.append(li);
    });
    box.append(list);
  } else box.append(h('p', 'bk-diag__note', empty));
  return box;
}
export const line = (...parts) => {
  const e = h('div', 'bk-diag__line');
  e.append(...parts.map((p) => (typeof p === 'string' ? h('span', '', p) : p)));
  return e;
};
/** Label / value rows. */
export function facts(rows) {
  const list = h('dl', 'bk-facts');
  for (const [label, value] of rows) list.append(h('dt', '', label), h('dd', '', value));
  return list;
}
/** "Alex Morgan" -> "AM". */
export const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
export const plainDate = (d) =>
  (typeof d === 'string' ? new Date(`${d}T00:00:00`) : d).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
