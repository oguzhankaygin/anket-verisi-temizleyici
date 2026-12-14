import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';

const root = new URL('../docs/', import.meta.url);
const read = path => readFileSync(new URL(path, root));

test('PWA önbelleği ve manifest dosyaları yayın köküyle eşleşir', async () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  for (const icon of manifest.icons) {
    const data = read(icon.src);
    if (icon.type !== 'image/png') continue;
    assert.equal(data.subarray(1, 4).toString(), 'PNG');
    assert.equal(data.readUInt32BE(16) + 'x' + data.readUInt32BE(20), icon.sizes);
  }
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  const handlers = new Map();
  const opened = [];
  let paths;
  runInNewContext(read('sw.js').toString(), {
    self: {registration: {scope: 'https://example.org/anket/'}, addEventListener: (name, cb) => handlers.set(name, cb)},
    URL, fetch: assert.fail, caches: {open: async name => {
      opened.push(name);
      return {addAll: items => { paths = items; }, match: async request => 'önbellek: ' + request.url};
    }}
  });
  let installation;
  handlers.get('install')({waitUntil: promise => { installation = promise; }});
  await installation;
  assert.deepEqual(opened, ['anket-verisi-temizleyici-v2']);
  const expected = ['./', ...readdirSync(root, {recursive: true, withFileTypes: true}).filter(item => item.isFile())
    .map(item => './' + relative(fileURLToPath(root), join(item.parentPath, item.name)).replaceAll('\\', '/'))
    .filter(path => path !== './sw.js')];
  assert.deepEqual([...paths].sort(), expected.sort());
  const url = 'https://example.org/anket/app.js';
  let response;
  handlers.get('fetch')({request: {method: 'GET', url}, respondWith: value => {response = value;}});
  assert.equal(await response, 'önbellek: ' + url);
  handlers.get('fetch')({request: {method: 'GET', url: 'https://claude.ai/new?q=test'}, respondWith: assert.fail});
  handlers.get('fetch')({request: {method: 'POST', url: 'https://example.org/anket/'}, respondWith: assert.fail});
});
