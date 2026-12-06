// End-to-end check of automatic site data cleanup in Chrome.
// See e2e/README.md. Usage: node e2e/run.mjs [dist/chrome]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname);
const extDir = path.resolve(
  process.argv[2] || path.join(here, '..', 'dist', 'chrome'),
);
const outDir = path.join(here, 'out');
fs.mkdirSync(outDir, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cad-e2e-'));
const sites = ['site-a.test', 'site-keep.test', 'tracker.test'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// A whitelisted local app with localStorage and IndexedDB.
const fileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cad-e2e-files-'));
const filePage = path.join(fileDir, 'app.html');
fs.writeFileSync(
  filePage,
  `<!doctype html><script>(async () => {
  if (location.hash === '#set') {
    localStorage.setItem('expenses', '42');
    await new Promise((resolve, reject) => {
      const r = indexedDB.open('expenses', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('items');
      r.onerror = reject;
      r.onsuccess = () => {
        const tx = r.result.transaction('items', 'readwrite');
        tx.objectStore('items').put('lunch', 1);
        tx.oncomplete = () => { r.result.close(); resolve(); };
      };
    });
  }
  window.__result = {
    ls: localStorage.getItem('expenses'),
    idb: (await indexedDB.databases()).map((d) => d.name),
  };
})();</script>`,
);

const launch = () =>
  chromium.launchPersistentContext(profile, {
    executablePath: path.join(here, 'chrome-wrapper.sh'),
    headless: false,
    args: [
      `--disable-extensions-except=${extDir}`,
      `--load-extension=${extDir}`,
      '--host-resolver-rules=MAP *.test 127.0.0.1',
      '--no-proxy-server',
      `--unsafely-treat-insecure-origin-as-secure=${sites.map((s) => 'http://' + s).join(',')}`,
      '--no-first-run',
    ],
  });

let ctx = await launch();
const getSW = async () =>
  ctx.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) ||
  (await ctx.waitForEvent('serviceworker', { timeout: 20000 }));
let sw = await getSW();
const extId = new URL(sw.url()).host;
await sleep(2000);

// CAD writes its state to storage only after the first change, so turn on
// automatic cleaning through the settings page first.
{
  const p = await ctx.newPage();
  await p.goto(
    `chrome-extension://${extId}/ui/settings/settings.html#tabSettings`,
  );
  await p
    .getByText('Clean a site when its last tab closes', { exact: true })
    .click();
  await sleep(2500);
  await p.close();
}

// Then use a 1 s delay and whitelist site-keep.test, and restart the browser so the background loads it.
await sw.evaluate(async (fileDirUrl) => {
  const s = JSON.parse((await chrome.storage.local.get('state')).state);
  const set = (name, value) =>
    (s.settings[name] = { ...(s.settings[name] || { name }), value });
  set('activeMode', true);
  set('delayBeforeClean', 1);
  set('showNotificationAfterCleanup', false);
  s.lists = {
    default: [
      {
        expression: '*.site-keep.test',
        listType: 'WHITE',
        id: 'keep1',
        storeId: 'default',
      },
      {
        expression: fileDirUrl,
        listType: 'WHITE',
        id: 'file1',
        storeId: 'default',
      },
    ],
  };
  await chrome.storage.local.set({ state: JSON.stringify(s) });
}, 'file://');
await ctx.close();
ctx = await launch();
sw = await getSW();
await sleep(2500);

const keeper = await ctx.newPage(); // keeps a window open
await keeper.goto('about:blank');

async function visit(url) {
  const p = await ctx.newPage();
  await p.goto(url);
  await p.waitForFunction(() => window.__result !== undefined, null, {
    timeout: 20000,
  });
  const r = await p.evaluate(() => ({
    first: window.__result,
    third: window.__thirdParty,
  }));
  return { page: p, r };
}

const setupFile = await visit(`file://${filePage}#set`);
await setupFile.page.close();
const setupA = await visit('http://site-a.test/setup');
const setupK = await visit('http://site-keep.test/setup');
await sleep(2000); // CAD registers its cleanup marker when the tab completes
await setupA.page.close();
await sleep(6000); // 1 s delay plus the cleanup itself
const probeA = await visit('http://site-a.test/probe');
const probeK = await visit('http://site-keep.test/probe');
const probeFile = await visit(`file://${filePage}`);

const result = {
  chrome: ctx.browser()?.version(),
  before: { siteA: setupA.r, siteKeep: setupK.r, file: setupFile.r },
  afterClosingSiteA: {
    siteA: probeA.r,
    siteKeep: probeK.r,
    file: probeFile.r,
  },
};
fs.writeFileSync(
  path.join(outDir, 'result.json'),
  JSON.stringify(result, null, 2),
);

const stored = (r) => ({
  cookie: r.cookie !== '',
  localStorage: r.localStorage > 0,
  indexedDB: r.indexedDB.length > 0,
  cacheStorage: r.cacheStorage.length > 0,
  opfs: r.opfs.length > 0,
  serviceWorkers: r.serviceWorkers.length > 0,
});
const failures = [];
const expect = (where, r, want, skip = []) => {
  for (const [k, v] of Object.entries(stored(r))) {
    if (!skip.includes(k) && v !== want)
      failures.push(`${where}: ${k} ${want ? 'missing' : 'left behind'}`);
  }
};
// Third-party iframes get neither cookies nor service workers here.
expect('site-a before', setupA.r.first, true);
expect('site-a iframe before', setupA.r.third, true, [
  'cookie',
  'serviceWorkers',
]);
expect('site-a after close', probeA.r.first, false);
expect('site-a iframe after close', probeA.r.third, false);
expect('whitelisted site', probeK.r.first, true);
expect('whitelisted site iframe', probeK.r.third, true, [
  'cookie',
  'serviceWorkers',
]);
const fileHas = (r) => r.first.ls === '42' && r.first.idb.includes('expenses');
if (!fileHas(setupFile.r)) failures.push('local file: setup failed');
if (!fileHas(probeFile.r))
  failures.push(
    'whitelisted local file: data lost ' + JSON.stringify(probeFile.r.first),
  );

await ctx.close();
console.log(`Chrome ${result.chrome}`);
if (failures.length) {
  console.error('FAIL\n  ' + failures.join('\n  '));
  process.exit(1);
}
console.log(
  'PASS: closed site fully cleaned (incl. embedded third-party storage), whitelisted site and local app kept.',
);
