/**
 * build-standalone.mjs — bundle the whole app into one self-contained .html file.
 *
 * `npm run build` gives a normal static site that needs to be served over http
 * (browsers refuse to load module scripts from file://). This script goes one
 * step further: it builds an IIFE bundle and inlines it, together with the CSS
 * and the favicon, into a single page that works when double-clicked from a
 * desktop with no server, no Node and no internet.
 *
 *     node scripts/build-standalone.mjs   ->  standalone/stack-to-4d.html
 */

import { rm, readFile, writeFile, mkdir, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'vite';

const root = new URL('..', import.meta.url).pathname;
const tmp = join(root, 'dist-standalone');
const out = join(root, 'standalone');
const outFile = join(out, 'stack-to-4d.html');

await rm(tmp, { recursive: true, force: true });

await build({
  root,
  configFile: false,
  base: './',
  logLevel: 'warn',
  build: {
    outDir: tmp,
    emptyOutDir: true,
    sourcemap: false,
    cssCodeSplit: false,
    assetsInlineLimit: 100 * 1024 * 1024,
    modulePreload: false,
    rollupOptions: {
      // one classic script: file:// has no module loader for external URLs
      output: { format: 'iife', inlineDynamicImports: true, entryFileNames: 'app.js' },
    },
  },
});

/** every file under `dir`, as paths relative to it */
async function walk(dir, prefix = '') {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...await walk(join(dir, entry.name), rel));
    else out.push(rel);
  }
  return out;
}

let html = await readFile(join(tmp, 'index.html'), 'utf8');
const files = await walk(tmp);
const jsName = files.find((f) => f.endsWith('.js'));
const cssName = files.find((f) => f.endsWith('.css'));
if (!jsName) throw new Error('build produced no JavaScript bundle');

const js = await readFile(join(tmp, jsName), 'utf8');
const css = cssName ? await readFile(join(tmp, cssName), 'utf8') : '';
if (css.length < 1000) throw new Error(`stylesheet missing from the build (${css.length} bytes)`);

// the built page may keep the script in <head> (module scripts defer); an inline
// classic script does not defer, so it has to run at the very end of <body>
const safeJs = js.replace(/<\/script/gi, '<\\/script');

html = html.replace(/<link[^>]*rel="stylesheet"[^>]*>/g, () => `<style>\n${css}\n</style>`);

const scriptTag = /<script[^>]*src="[^"]*\.js"[^>]*><\/script>/;
if (!scriptTag.test(html)) throw new Error('inlining failed: no bundle script tag found');
html = html.replace(scriptTag, '');
// a replacer function, not a replacement string: minified JS is full of `$&`,
// `$'` and `$` + backtick, which String.replace would expand into the document
html = html.replace('</body>', () => `<script>\n${safeJs}\n</script>\n  </body>`);

if (/<script[^>]*src=|<link[^>]*rel="stylesheet"/.test(html) || !html.includes('<style>')) {
  throw new Error('inlining failed: the page still points at external files');
}

await mkdir(out, { recursive: true });
await writeFile(outFile, html);
await rm(tmp, { recursive: true, force: true });

const kb = (Buffer.byteLength(html) / 1024).toFixed(0);
console.log(`standalone/stack-to-4d.html  ${kb} kB — one file, no server needed`);
