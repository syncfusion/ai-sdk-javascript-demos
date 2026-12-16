import { apisUsedIn } from '../api-catalog';
import { createElement } from '../dom';
import { renderTree } from './file-tree';
import { buildTree, firstFile } from './tree-model';
/**
 * Source and API panels for one sample.
 *
 * The source shown is the real code: Vite bundles each file's text with `?raw`, so the viewer can never drift from
 * what runs. A sample's files are its folder under `src/samples/` plus the shared `src/sdk/` files it imports.
 */
const sampleFiles = import.meta.glob('../samples/**/*.js', { query: '?raw', import: 'default' });
const sdkFiles = import.meta.glob('../sdk/*.js', { query: '?raw', import: 'default' });
/** Loads the sample's files, then the shared SDK files they import (one level, in import order). */
export async function loadSampleSource(folder) {
  const prefix = `../samples/${folder}/`;
  const own = await Promise.all(
    Object.keys(sampleFiles)
      .filter((key) => key.startsWith(prefix))
      .sort()
      .map(async (key) => ({
        path: `src/samples/${folder}/${key.slice(prefix.length)}`,
        text: await sampleFiles[key]()
      }))
  );
  const shared = new Set();
  for (const file of own) {
    for (const match of file.text.matchAll(/from '(?:\.\.\/)+sdk\/([\w-]+)'/g)) shared.add(match[1]);
  }
  const sdk = await Promise.all(
    [...shared]
      .filter((name) => sdkFiles[`../sdk/${name}.js`])
      .map(async (name) => ({ path: `src/sdk/${name}.js`, text: await sdkFiles[`../sdk/${name}.js`]() }))
  );
  return [...own, ...sdk];
}
const KEYWORDS = new Set(
  (
    'import export from const let var function return if else for of in while switch case break default ' +
    'new class extends interface type async await try catch finally throw typeof instanceof void as readonly public private ' +
    'true false null undefined this'
  ).split(' ')
);
const TOKEN =
  /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|((?<=[(,=:?!&|{;[]\s*)\/(?![*/])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)|\b([A-Za-z_$][\w$]*)\b|(\d+(?:\.\d+)?)/g;
/** Minimal JavaScript highlighting. Built from text nodes only: source text is never parsed as markup. */
export function highlight(code) {
  const out = document.createDocumentFragment();
  let last = 0;
  const span = (cls, text) => {
    out.append(createElement('span', { className: cls, text }));
  };
  for (const m of code.matchAll(TOKEN)) {
    const [text, comment, str, word, num] = m;
    const at = m.index ?? 0;
    if (word && !KEYWORDS.has(word)) continue;
    out.append(code.slice(last, at));
    if (comment) span('tok-comment', text);
    else if (str) span('tok-string', text);
    else if (word) span('tok-keyword', text);
    else if (num) span('tok-number', text);
    last = at + text.length;
  }
  out.append(code.slice(last));
  return out;
}
function copyButton(getText) {
  const button = createElement('button', {
    className: 'source-copy e-btn e-small',
    text: 'Copy file',
    attrs: { type: 'button', 'aria-label': 'Copy file' }
  });
  button.addEventListener('click', () => {
    void navigator.clipboard?.writeText(getText()).then(() => {
      button.textContent = 'Copied';
      setTimeout(() => {
        button.textContent = 'Copy file';
      }, 1500);
    });
  });
  return button;
}
/** Folder tree on the left, selected file's path and highlighted code with a copy button on the right. */
export function renderSourcePanel(files) {
  const root = createElement('div', { className: 'source-panel' });
  if (!files.length) {
    root.append(createElement('p', { className: 'pg-empty', text: 'No source files were found for this sample.' }));
    return root;
  }
  const viewer = createElement('div', { className: 'source-viewer' });
  const path = createElement('span', { className: 'source-path' });
  const code = createElement('code', {});
  const gutter = createElement('span', { className: 'source-gutter', attrs: { 'aria-hidden': 'true' } });
  const pre = createElement('pre', { className: 'source-code', attrs: { tabindex: '0' } });
  pre.append(gutter, code);
  const tree = renderTree(buildTree(files), (file) => select(file));
  let current = firstFile(buildTree(files)) ?? files[0];
  const bar = createElement('div', { className: 'source-bar' });
  bar.append(
    path,
    copyButton(() => current.text)
  );
  viewer.append(bar, pre);
  const select = (file) => {
    current = file;
    tree.select(file);
    path.textContent = file.path.split('/').join(' / ');
    gutter.textContent = file.text
      .split('\n')
      .map((_, i) => i + 1)
      .join('\n');
    code.replaceChildren(highlight(file.text));
  };
  root.append(tree.element, viewer);
  select(current);
  return root;
}
/** Name / Type / Description table of the AI SDK APIs found in the sample's source, linked to the user guide. */
export function renderApiPanel(files) {
  const apis = apisUsedIn(files.map((f) => f.text).join('\n'));
  const root = createElement('div', { className: 'api-panel' });
  if (!apis.length) {
    root.append(createElement('p', { className: 'pg-empty', text: 'This sample uses no AI SDK API yet.' }));
    return root;
  }
  const list = createElement('ul', { className: 'api-cards' });
  for (const api of apis) {
    const card = createElement('li', { className: 'api-card' });
    const pkg = /\/api\/([\w-]+)\//.exec(api.url)?.[1];
    card.append(createElement('h3', { className: 'api-card__name', text: api.name }));
    if (pkg)
      card.append(createElement('p', { className: 'api-card__ns', text: `@syncfusion/${pkg} \u00b7 ${api.type}` }));
    card.append(createElement('p', { className: 'api-card__desc', text: api.description }));
    card.append(
      createElement('a', {
        className: 'api-card__link',
        text: 'API reference \u2197',
        attrs: { href: api.url, target: '_blank', rel: 'noopener noreferrer' }
      })
    );
    list.append(card);
  }
  root.append(list);
  return root;
}
