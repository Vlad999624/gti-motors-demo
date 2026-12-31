import { readFile, writeFile } from 'node:fs/promises';
import { parseBusinessScript } from './server.mjs';

const read = file => readFile(new URL(file, import.meta.url), 'utf8');
const business = parseBusinessScript(await read('business.js'));
const media = {webp:'image/webp', jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', avif:'image/avif', svg:'image/svg+xml', woff2:'font/woff2'};
async function inline(file) {
  const type = media[file.split('.').pop().toLowerCase()];
  if (!type || /[\\/]/.test(file)) throw new Error('Проверьте имя файла ' + file);
  const bytes = await readFile(new URL('assets/' + file, import.meta.url));
  return 'data:' + type + ';base64,' + bytes.toString('base64');
}

const files = new Set([
  ...business.gallery.flatMap(item => [item.file, item.thumb]),
  ...business.categories.map(item => item.image),
  business.reviewBackdrop
].filter(Boolean));
const assets = {};
for (const file of files) assets[file] = await inline(file);
let html = await read('index.html');
let styles = await read('style.css');
for (const face of ['onest-cyrillic.woff2','onest-latin.woff2']) {
  styles = styles.replace('assets/' + face, await inline(face));
}
html = html.replace('<link rel="stylesheet" href="style.css">', () => '<style>' + styles + '</style>')
  .replace(/<script defer src="(?:app|business)\.js"[^>]*><\/script>/g, '');
for (const file of ['mark.svg', 'cover-small.webp', 'cover.webp']) {
  html = html.replace('assets/' + file, await inline(file));
}
const safeData = value => JSON.stringify(value).replaceAll('<', '\\u003c');
const boot = '<script>window.previewAssets=' + safeData(assets) + ';window.BUSINESS=' + safeData(business) + ';</script>';
const script = '<script>' + await read('app.js') + '</script>';
const license = '<!-- ' + await read('assets/OFL.txt') + ' -->';
const output = new URL('../Demo.html', import.meta.url);
await writeFile(output, html.replace('</body>', () => boot + script + license + '</body>'));
console.log('Готово', output.href);
