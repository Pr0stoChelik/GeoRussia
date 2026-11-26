import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../dist/', import.meta.url);
const files = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile() && entry.name !== 'sw.js')
  .map(entry => entry.parentPath.endsWith('assets') ? 'assets/' + entry.name : entry.name)
  .sort();
const hash = createHash('sha256');
for (const file of files) hash.update(await readFile(new URL(file, root)));
const cache = 'georussia-' + hash.digest('hex').slice(0, 16);
await writeFile(new URL('sw.js', root), `
const CACHE = ${JSON.stringify(cache)};
const ASSETS = ${JSON.stringify(files)};
const key = path => new URL(path, self.registration.scope).href;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS.map(key))));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(names => Promise.all(names
    .filter(name => name.startsWith('georussia-') && name !== CACHE)
    .map(name => caches.delete(name)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const url = new URL(request.url);
  if (request.mode === 'navigate' && (url.pathname === new URL('./', self.registration.scope).pathname || url.pathname === new URL('index.html', self.registration.scope).pathname)) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(key('index.html'))).then(hit => hit || fetch(request)));
    return;
  }
  if (ASSETS.some(asset => key(asset) === request.url)) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(request.url, { ignoreVary: true })).then(hit => hit || fetch(request)));
  }
});
`);
