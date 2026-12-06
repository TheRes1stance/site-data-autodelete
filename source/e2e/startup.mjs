// End-to-end check of "clean everything except the whitelist" in Chrome.
// See e2e/README.md. Usage: node e2e/startup.mjs [dist/chrome]
//
// Chrome sends runtime.onStartup only to extensions installed in the profile.
// One loaded with --load-extension (as here) gets onInstalled('install') on
// every launch instead, so the test runs the same cleanup from the popup's
// "Clean all except whitelist now" button, which calls the same code.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname);
const extDir = path.resolve(
  process.argv[2] || path.join(here, '..', 'dist', 'chrome'),
);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sdad-startup-'));
const fileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdad-files-'));
const filePage = path.join(fileDir, 'tracker.html');
// A local app like the expense tracker: localStorage and IndexedDB.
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
const sites = [
  'site-a.test',
  'site-keep.test',
  'app.site-keep.test',
  'tracker.test',
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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

// Save state once through the UI, then set it up and restart.
{
  const p = await ctx.newPage();
  await p.goto(
    `chrome-extension://${extId}/ui/settings/settings.html#tabSettings`,
  );
  await p
    .getByText(
      'Clean everything except the whitelist when the browser starts',
      { exact: true },
    )
    .click();
  await sleep(2500);
  await p.close();
}
await sw.evaluate(async (fileDirUrl) => {
  const s = JSON.parse((await chrome.storage.local.get('state')).state);
  const set = (name, value) =>
    (s.settings[name] = { ...(s.settings[name] || { name }), value });
  set('startupCleanup', true);
  set('activeMode', false);
  set('showNotificationAfterCleanup', false);
  const e = (expression, id) => ({
    expression,
    listType: 'WHITE',
    id,
    storeId: 'default',
  });
  s.lists = { default: [e('*.site-keep.test', 'k'), e(fileDirUrl, 'f')] };
  await chrome.storage.local.set({ state: JSON.stringify(s) });
}, 'file://');
await ctx.close();

// Create data everywhere (tab-close cleaning is off, so it stays).
ctx = await launch();
sw = await getSW();
await sleep(2500);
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
  await p.close();
  return r;
}
const keeper = await ctx.newPage();
await keeper.goto('about:blank');
const before = {
  siteA: await visit('http://site-a.test/setup'),
  keep: await visit('http://site-keep.test/setup'),
  keepSub: await visit('http://app.site-keep.test/setup'),
  file: await visit(`file://${filePage}#set`),
};
await sleep(3000);

// Run the browser start cleanup from the popup.
async function cleanAllExceptWhitelist() {
  const popup = await ctx.newPage();
  await popup.goto(`chrome-extension://${extId}/ui/popup/popup.html`);
  await popup.locator('[data-bs-target="#cleanCollapse"]').click();
  await popup
    .getByText('Clean all except whitelist now', { exact: true })
    .click();
  await sleep(6000);
  await popup.close();
}
await cleanAllExceptWhitelist();
const after = {
  siteA: await visit('http://site-a.test/probe'),
  keep: await visit('http://site-keep.test/probe'),
  keepSub: await visit('http://app.site-keep.test/probe'),
  file: await visit(`file://${filePage}`),
};

// Take the local folder off the whitelist in the settings page: now the
// local files' data goes too.
{
  const p = await ctx.newPage();
  await p.goto(
    `chrome-extension://${extId}/ui/settings/settings.html#tabExpressionList`,
  );
  const row = p.locator('tr', { hasText: 'file://' });
  await row.locator('button[title="Remove from whitelist"]').click();
  await sleep(1500);
  await p.close();
}
await cleanAllExceptWhitelist();
const fileAfterRemoval = await visit(`file://${filePage}`);
await ctx.close();

const has = (r) => ({
  cookie: r.cookie !== '',
  localStorage: r.localStorage > 0,
  indexedDB: r.indexedDB.length > 0,
  cacheStorage: r.cacheStorage.length > 0,
  opfs: r.opfs.length > 0,
  serviceWorkers: r.serviceWorkers.length > 0,
});
const failures = [];
const check = (where, r, want, skip = []) => {
  for (const [k, v] of Object.entries(has(r))) {
    if (!skip.includes(k) && v !== want)
      failures.push(`${where}: ${k} ${want ? 'missing' : 'left behind'}`);
  }
};
check('site-a before', before.siteA.first, true);
check('site-a after start', after.siteA.first, false);
check('site-a iframe after start', after.siteA.third, false);
check('whitelisted site after start', after.keep.first, true);
check('whitelisted subdomain after start', after.keepSub.first, true);
if (
  before.file.first.ls !== '42' ||
  !before.file.first.idb.includes('expenses')
)
  failures.push(
    'local file: setup failed ' + JSON.stringify(before.file.first),
  );
if (after.file.first.ls !== '42')
  failures.push('whitelisted local file: localStorage lost');
if (!after.file.first.idb.includes('expenses'))
  failures.push('whitelisted local file: IndexedDB lost');
if (fileAfterRemoval.first.ls !== null || fileAfterRemoval.first.idb.length)
  failures.push(
    'local file off the whitelist: data left behind ' +
      JSON.stringify(fileAfterRemoval.first),
  );
fs.mkdirSync(path.join(here, 'out'), { recursive: true });
fs.writeFileSync(
  path.join(here, 'out', 'startup.json'),
  JSON.stringify({ before, after, fileAfterRemoval }, null, 2),
);
if (failures.length) {
  console.error('FAIL\n  ' + failures.join('\n  '));
  process.exit(1);
}
console.log(
  'PASS: everything was cleaned except the whitelist (incl. its subdomain and local files); off the whitelist, local files were cleaned too.',
);
