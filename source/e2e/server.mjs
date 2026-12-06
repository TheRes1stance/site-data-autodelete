import http from 'node:http';

const probeJs = `
async function probe() {
  const r = { cookie: document.cookie, localStorage: localStorage.length };
  r.indexedDB = (await indexedDB.databases()).map((d) => d.name);
  r.cacheStorage = await caches.keys();
  r.opfs = [];
  const root = await navigator.storage.getDirectory();
  for await (const [name] of root.entries()) r.opfs.push(name);
  r.serviceWorkers = (await navigator.serviceWorker.getRegistrations()).map((x) => x.scope);
  return r;
}
async function fill(prefix) {
  document.cookie = prefix + 'cookie=1; max-age=3600; path=/';
  localStorage.setItem(prefix + 'ls', '1');
  sessionStorage.setItem(prefix + 'ss', '1');
  await new Promise((res, rej) => {
    const q = indexedDB.open(prefix + 'db', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('s');
    q.onsuccess = () => { q.result.close(); res(); };
    q.onerror = () => rej(q.error);
  });
  const c = await caches.open(prefix + 'cache');
  await c.put('/x', new Response('hi'));
  const root = await navigator.storage.getDirectory();
  const fh = await root.getFileHandle(prefix + 'file', { create: true });
  const w = await fh.createWritable(); await w.write('hello'); await w.close();
}
function frame(src) {
  return new Promise((res) => {
    window.addEventListener('message', (e) => res(e.data), { once: true });
    const f = document.createElement('iframe'); f.src = src; document.body.appendChild(f);
  });
}`;

const page = (body) =>
  `<!doctype html><html><body><script>${probeJs}\n${body}</script></body></html>`;

const routes = {
  '/setup': page(`(async () => {
    await fill('first_');
    await navigator.serviceWorker.register('/sw.js', { scope: '/sw-scope/' });
    window.__thirdParty = await frame('http://tracker.test/tsetup');
    window.__result = await probe();
  })().catch((e) => { window.__result = { error: String(e) }; });`),
  '/probe': page(`(async () => {
    window.__thirdParty = await frame('http://tracker.test/tprobe');
    window.__result = await probe();
  })().catch((e) => { window.__result = { error: String(e) }; });`),
  '/tsetup': page(`(async () => {
    await fill('third_');
    parent.postMessage(await probe(), '*');
  })().catch((e) => parent.postMessage({ error: String(e) }, '*'));`),
  '/tprobe': page(`probe().then((r) => parent.postMessage(r, '*'),
    (e) => parent.postMessage({ error: String(e) }, '*'));`),
  '/sw.js': `self.addEventListener('install', () => self.skipWaiting());`,
};

http
  .createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    const body = routes[path];
    if (body === undefined) {
      res.writeHead(404);
      res.end('nf');
      return;
    }
    res.writeHead(200, {
      'content-type': path.endsWith('.js') ? 'text/javascript' : 'text/html',
      'cache-control': 'max-age=3600',
    });
    res.end(body);
  })
  .listen(80, '127.0.0.1', () => console.log('listening'));
