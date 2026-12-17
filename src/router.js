/**
 * Hash-based routing (`#/generation/source`).
 *
 * Hash routing keeps the app deployable as static files under any sub-path and
 * survives a full page reload on a deep link, which the sample browser relies on.
 */
const ROUTE_PREFIX = '#/';
export const TABS = ['app', 'demo', 'code', 'api', 'options', 'timeline'];
export function readRoute() {
  const hash = window.location.hash;
  const path = hash.startsWith(ROUTE_PREFIX) ? decodeURIComponent(hash.slice(ROUTE_PREFIX.length)) : '';
  const [sampleId = '', tab = '', ...rest] = path.split('/');
  return { sampleId, tab, sub: rest.join('/') };
}
export function routeHash(sampleId, tab = 'demo', sub = '') {
  return `${ROUTE_PREFIX}${[sampleId, tab, sub].filter(Boolean).join('/')}`;
}
export function writeRoute(sampleId, tab = 'demo', sub = '') {
  const next = routeHash(sampleId, tab, sub);
  if (window.location.hash !== next) window.location.hash = next;
}
/** Rewrites the hash without adding a history entry, for normalising a bad route. */
export function replaceRoute(sampleId, tab = 'demo', sub = '') {
  history.replaceState(null, '', routeHash(sampleId, tab, sub));
}
export const isTab = (value) => TABS.includes(value);
/** `source` was the old name of Code View; old links keep working. */
export const normalizeTab = (value) => (value === 'source' ? 'code' : value);
/** `#/` shows the catalog. */
export const isCatalog = (route) => route.sampleId === '';
export function writeCatalogRoute() {
  if (window.location.hash !== ROUTE_PREFIX) window.location.hash = ROUTE_PREFIX;
}
/**
 * Invokes `onChange` with the current route immediately, then on every hash
 * change. Returns a function that removes the listener.
 */
export function startRouter(onChange) {
  const handleChange = () => onChange(readRoute());
  window.addEventListener('hashchange', handleChange);
  handleChange();
  return () => window.removeEventListener('hashchange', handleChange);
}
