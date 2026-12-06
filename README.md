# Site Data AutoDelete

When you close a tab, this extension deletes the site's cookies and, if you
turn it on, its other storage too: localStorage, IndexedDB, Cache Storage,
file systems, service workers and the HTTP cache. Sites you trust stay on a
whitelist (kept) or greylist (kept until the browser restarts).

It is a personal fork of [Cookie AutoDelete](https://github.com/Cookie-AutoDelete/Cookie-AutoDelete)
by Kenny Do and contributors, built on the Manifest V3 port
[Cookie-AutoDelete-MV3](https://github.com/median-dxz/Cookie-AutoDelete-MV3)
by median-dxz, and is distributed under the MIT License. It is not affiliated
with either project.

## Main features

- Automatically deletes cookies from closed tabs
- Whitelist/Greylist support for cookies
- Easily export/import your configurations
- Clear all cookies for a domain
- Supports manual mode cleaning from the popup
- Easily see the number of cookies for a site
- Support for Container Tabs (Firefox only)
- Optionally deletes other site data of closed sites too (see below)

### Site data cleanup

Besides cookies, the extension can remove a closed site's other storage. Turn each type
on under **Settings → Other Browsing Data Cleanup Options**; whitelisted and
greylisted sites keep each type unless their expression options say otherwise.

| Storage                                         | Chrome 120+ |   Firefox 140+    |
| :---------------------------------------------- | :---------: | :---------------: |
| Cookies (incl. partitioned)                     |      ✓      |         ✓         |
| localStorage (and sessionStorage)               |      ✓      |  ✓ per container  |
| IndexedDB                                       |      ✓      |  ✓ per container  |
| Cache Storage (Cache API)                       |      ✓      |         —         |
| File systems, incl. Origin Private File System  |      ✓      |         —         |
| Service workers                                 |      ✓      | ✓ all containers¹ |
| HTTP cache                                      |      ✓      | ✓ all containers¹ |
| Third-party storage embedded in the closed site |      ✓      |         —         |

¹ Firefox can only remove these for a site in every container at once, so CAD
skips them while the site is still open in any container.

Firefox's `browsingData` API has no per-site removal for the Cache API, OPFS or
partitioned third-party storage, so those are left in place there. Neither
browser lets extensions remove per-site Shared Storage, Private State Tokens,
interest groups, media licenses, HSTS or permissions.

Built and tested against Chrome 158 (end-to-end, see [`e2e/`](e2e/README.md))
and Firefox 161 (manifest validated with `addons-linter`).

### Usage

1. Add the sites you want to keep cookies for to the whitelist (permanently) or greylist (until browser restart)
2. Enable "Automatic Cleaning" in settings or "Auto-Clean" in popup
3. Watch those unused cookies disappear :)

## Installation

- **Chrome:** unzip `Site-Data-AutoDelete_<version>_Chrome.zip` into a folder, open
  `chrome://extensions`, turn on Developer mode and choose **Load unpacked**.
  To update, replace the folder's contents (or use another folder) and click
  **Reload**; the extension ID and settings stay the same.
- **Firefox:** the build is unsigned. Load it as a temporary add-on from
  `about:debugging`, or install it permanently in Developer Edition/Nightly
  with `xpinstall.signatures.required` set to `false`, or sign it on AMO under
  your own ID (see below).

Translations: English and Russian.

## Development

### Requirements

- Node.js `^22.13.0` or `>=24`
- npm 10 or later

### Building

The icons in `extension/icons` are generated from the SVGs in `tools/icons/generate.py` (needs `rsvg-convert`): `python3 tools/icons/generate.py`.

Install dependencies, then start the development server for the target browser:

```shell
npm install
npm run dev:chrome
# or for Firefox development
npm run dev:firefox
```

Keep the development server running, then load the generated unpacked extension using the browser-specific steps below.

#### Testing

- Chrome: load `/dist/chrome` as an unpacked extension from `chrome://extensions`.
- Firefox: use [web-ext](https://extensionworkshop.com/documentation/develop/getting-started-with-web-ext/#Testing_out_an_extension), or go to `about:debugging` and load `/dist/firefox/manifest.json`.

Run the unit tests and lint checks with:

```shell
npm test
npm run lint
```

#### Building

| Purpose                          | Chrome                   | Firefox                   |
| -------------------------------- | ------------------------ | ------------------------- |
| Compile to an unpacked directory | `npm run compile:chrome` | `npm run compile:firefox` |
| Package an existing directory    | `npm run package:chrome` | `npm run package:firefox` |
| Compile and package              | `npm run build:chrome`   | `npm run build:firefox`   |

`npm run build` builds both browsers. Unpacked builds are written to `/dist`; ZIP artifacts are written to `/builds`. Firefox ZIPs are unsigned test artifacts.

The Firefox build keeps the original add-on ID (`CookieAutoDelete@kennydo.com`), so it can take over an installed Cookie AutoDelete and its settings. Release Firefox only installs signed add-ons, and AMO will not sign that ID for anyone but its owner, so to sign your own copy (for example as an unlisted add-on) build it with your own ID:

```shell
GECKO_ID=cad-ne@example.org npm run build:firefox
```

The Chrome build's ID is pinned by the public `key` in `manifest.json` to `bbnlkbmiapeafcefjamdpopkimfnmfnf`, whichever folder it is loaded from, so updates keep their settings. The matching private key is not in the repository; it is only needed to pack a `.crx` with the same ID. The Firefox build drops the `key` field.

## Documentation

Full documentation can be found in the upstream [wiki](https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/wiki/Documentation).
