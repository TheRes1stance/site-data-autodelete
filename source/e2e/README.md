# End-to-end check (Chrome)

Loads the built extension into Chrome, lets two test sites create every kind
of storage (cookies, localStorage, IndexedDB, Cache Storage, OPFS, a service
worker, and the same in a third-party iframe), closes one of them, and checks
that the extension removed everything for the closed site while the whitelisted one kept
its data.

Run from `source/`:

```sh
npm run compile
npm i --no-save playwright-core
sudo node e2e/server.mjs &          # serves the test sites on 127.0.0.1:80
CHROME=/path/to/chrome xvfb-run -a node e2e/run.mjs   # or without xvfb-run on a desktop
CHROME=/path/to/chrome xvfb-run -a node e2e/startup.mjs
```

`run.mjs` also checks that a local app (a `file://` page with localStorage and
IndexedDB) keeps its data when other sites are cleaned, with "All local files"
(`file://`) on the whitelist.

`startup.mjs` checks "delete all site data except the whitelist": it creates data
on a plain site, a whitelisted `*.site-keep.test` (and its subdomain) and a
local app with "All local files" (`file://`) on the whitelist, runs the cleanup
and checks that only the plain site lost its data. It then removes "All local
files" from the whitelist in the settings page, runs the cleanup again and checks that the local files' data is
gone too. Chrome never sends `runtime.onStartup` to an extension loaded with
`--load-extension` (it sends `onInstalled` on every launch instead), so the test
runs the cleanup from the popup button, which calls the same code.

Notes:

- Port 80 is needed because CAD builds plain `http://host` origins without a port.
- Use Chrome for Testing or Chromium: branded Google Chrome ignores `--load-extension`.
- `chrome-wrapper.sh` removes Playwright's default `ThirdPartyStoragePartitioning`
  opt-out, so iframes get partitioned storage like in a normal browser.
