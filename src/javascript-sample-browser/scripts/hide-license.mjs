// Mirrors the `gulp hide-license` task of ej2-sample-helper-test, applied to this folder's own
// node_modules (the gulp task only reaches the repo-root copy). Run from this folder; idempotent.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const base = join(process.cwd(), 'node_modules/@syncfusion/ej2-base');
const targets = [
  ['dist/ej2-base.umd.min.js', 'it.validate(component)'],
  ['dist/es6/ej2-base.es5.js', 'licenseValidator.validate(component)'],
  ['dist/es6/ej2-base.es2015.js', 'licenseValidator.validate(component)'],
  ['src/validate-lic.js', 'licenseValidator.validate(component)'],
];

let patched = 0;
for (const [file, pattern] of targets) {
  const path = join(base, file);
  if (!existsSync(path)) continue;
  const source = readFileSync(path, 'utf8');
  if (!source.includes(pattern)) continue;
  writeFileSync(path, source.replace(pattern, 'true'));
  patched++;
}
// Vite's pre-bundled deps would keep the unpatched copy.
if (patched) rmSync(join(process.cwd(), 'node_modules/.vite'), { recursive: true, force: true });
console.log(`hide-license: patched ${patched} ej2-base file(s)`);
