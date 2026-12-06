# End-to-end check (Chrome)

Loads the built extension into Chrome, lets two test sites create every kind
of storage (cookies, localStorage, IndexedDB, Cache Storage, OPFS, a service
worker, and the same in a third-party iframe), closes one of them, and checks
that CAD removed everything for the closed site while the whitelisted one kept
its data.

```sh
npm run build:chrome
npm i --no-save playwright-core
sudo node e2e/server.mjs &          # serves the test sites on 127.0.0.1:80
CHROME=/path/to/chrome xvfb-run -a node e2e/run.mjs   # or without xvfb-run on a desktop
```

Notes:

- Port 80 is needed because CAD builds plain `http://host` origins without a port.
- Use Chrome for Testing or Chromium: branded Google Chrome ignores `--load-extension`.
- `chrome-wrapper.sh` removes Playwright's default `ThirdPartyStoragePartitioning`
  opt-out, so iframes get partitioned storage like in a normal browser.
- There is no Firefox equivalent yet; Firefox cannot load unsigned add-ons
  through Playwright.
