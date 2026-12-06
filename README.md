# Site Data AutoDelete

**English** · [Русский](README.ru.md)

A Chrome extension that deletes everything websites store on your computer,
except for the sites on your whitelist. It is a personal fork of
[Cookie AutoDelete](https://github.com/Cookie-AutoDelete/Cookie-AutoDelete) by
Kenny Do and contributors, built on the Manifest V3 port
[Cookie-AutoDelete-MV3](https://github.com/median-dxz/Cookie-AutoDelete-MV3) by
median-dxz, and is distributed under the MIT License. It is not affiliated with
either project.

## What it does

**Whitelist.** A plain list of sites that keep everything. Nothing else is
kept.

- An entry always covers the site and all its subdomains. Typing
  `google.com`, `www.google.com` or `https://google.com/maps` saves
  `*.google.com`.
- **All local files** (`file://`) is a single entry. Chrome keeps the data of
  all local files (pages opened from your disk) together, under one origin, so
  they can only be kept or cleaned together. Any `file://` address you add
  becomes this entry.
- IP addresses (`192.168.1.1`), ranges (`10.0.0.0/8`) and regular expressions
  (`/google\.(ca|com)$/`) work for special cases.
- Add the current site from the popup in one click, or type several entries
  separated by commas on the Whitelist page. Entries can be edited, removed,
  exported and imported (files from older versions are accepted).

**What gets cleaned.** Always everything a site stores: cookies (including
partitioned ones), localStorage and sessionStorage, IndexedDB, Cache Storage,
file systems (including the Origin Private File System), service workers and
the HTTP cache. Storage that a cleaned site left inside other sites (in
third-party iframes) goes with it. There is nothing to choose per site or per
type.

**When.**

- **When its last tab closes** (_Clean a site when its last tab closes_, popup
  switch _Tab close_): the site is cleaned after a delay you set, so a tab
  closed by mistake can be reopened. Sites still open in other tabs are kept.
- **At browser start** (_Clean everything except the whitelist when the
  browser starts_, popup switch _Browser start_): the data of every site that
  is not whitelisted is removed, including sites the extension has never
  seen. Sites in tabs restored from the last session are kept unless you turn
  on _Also clean sites in tabs restored at start_. Cleaning while the browser
  closes is not possible: Chrome stops extensions before it quits.
- **By hand**, from the popup:
  - **Clean**: as on tab close, for all sites that are not open;
  - **Clean, include open tabs**: the same, open tabs included;
  - **Clean all except whitelist now**: the browser start cleanup, now;
  - **Clean everything of this site**: the current site, whitelisted or not.
- Optionally, **expired cookies** are removed even from whitelisted sites
  (_Clean All Expired Cookies_).

**Cleanup log.** The last 10 cleanups. Each entry shows what started it, when,
how many cookies and sites were cleaned, and a table of sites with the removed
cookies and whether their site data went. **Restore cookies** puts back the
cookies of an entry (other site data cannot be restored). The popup shows the
latest three. The About page counts the cookies removed in this session and in
total. Incognito windows are not logged.

**Other features.**

- The toolbar icon shows the number of cookies of the current site and turns
  red on sites that will be cleaned (or keeps its default look, if you prefer);
  it is grey while both kinds of automatic cleaning are off.
- Notifications after automatic and manual cleanups, with a duration you set.
- Settings export and import, reset to defaults.
- A "?" next to every setting explains it on hover.
- A debug mode that logs every decision to the extension's console.
- English and Russian.

## Limits

- Chrome cannot match patterns when it removes data of all sites at once, so
  at browser start a subdomain of a whitelisted site (`mail.google.com` for
  `*.google.com`) is kept once you have visited it; the extension remembers
  visited whitelisted hosts (up to 3000, for 180 days). Regular-expression
  entries work the same way.
- Local files have no cookies, so their data is cleaned only at browser start
  and by **Clean all except whitelist now**, and only if **All local files**
  is not on the whitelist.
- In incognito windows only cookies are cleaned (with incognito access
  allowed); Chrome deletes their other data when the incognito session ends.
- Chrome does not let extensions remove per-site Shared Storage, Private State
  Tokens, interest groups, media licenses, HSTS or permissions.

## Changes from Cookie AutoDelete

**Platform**

- Manifest V3 (from the Cookie-AutoDelete-MV3 port), built and tested for
  Chrome 158; minimum Chrome 120. Other Chromium browsers should work too.
- Chrome only: the Firefox build, containers, first-party isolation and all
  Firefox and Android code paths were removed.
- The extension ID is pinned by a key in the manifest
  (`bbnlkbmiapeafcefjamdpopkimfnmfnf`), so it does not depend on the folder it
  is loaded from and updates keep their settings.
- The code lives in `source/`; the repository root holds only the READMEs,
  the license and one CI workflow (tests, lint, build, release). The changelog,
  privacy policy, issue templates, CodeQL, Dependabot and tag release
  workflows were removed.
- Renamed to Site Data AutoDelete, with a new icon (a page breaking up into
  pixels) in sharp 16/32/48 px versions.

**Cleaning**

- Cleans all site data, not only cookies: Cache Storage and file systems
  (including the Origin Private File System) were added, every type is always
  on, and storage embedded by a site in other sites (partitioned third-party
  storage) is removed with it.
- New browser start cleanup that removes the data of every non-whitelisted
  site at once, including sites without cookies, plus the popup button
  **Clean all except whitelist now**.
- Fixed: cleaning incognito cookies no longer removes the regular profile's
  site data.

**Whitelist**

- One plain whitelist that keeps everything. Removed: the greylist (and its
  cleanup on browser restart), per-entry options (keep cache, keep
  localStorage, keep only some cookies…), default expression options and
  per-container lists. Old lists are converted on update.
- Every entry covers subdomains; `www.`, `https://` and paths are dropped
  when you add a site.
- Local files are one entry, **All local files**. Fixed: local files used to
  be stored escaped by the popup and never matched.

**Interface**

- New minimal, light-only look for the popup and settings; the settings pages
  use the full window width.
- Short explanations on hover ("?") instead of links to the old project's
  documentation.
- The popup has switches for tab-close cleaning, browser start cleanup and
  notifications, one **+ Whitelist** button for the current site and one
  **Clean everything of this site** action.
- A clearer cleanup log (see above).
- Importing settings exported by older versions works again; unknown settings
  are skipped.
- Notifications no longer name sites cleaned in incognito windows.
- The old "CAD" abbreviation is gone from notifications, exported file names
  and debug output.

**Removed**

- Settings for cleaning discarded tabs and cleaning on domain change; the
  per-type site data settings and "clean existing data when a type is turned
  on"; the Plugin Data option.
- The right-click menu, font size settings and theme settings (dark theme).
- The Welcome page, release notes, the "show popup on new version" setting,
  links to the old project's issue tracker, store pages and translation site,
  and all translations except English and Russian.

**Testing**

- Unit tests were rewritten for the new behaviour, and end-to-end tests in a
  real Chrome check tab-close cleanup (all storage types, third-party
  iframes, whitelisted sites and local files) and the browser start cleanup
  (see [`source/e2e/`](source/e2e/README.md)).

## Installation

Download `Site-Data-AutoDelete_<version>_Chrome.zip` from
[Releases](https://github.com/TheRes1stance/site-data-autodelete/releases), unzip it into a folder, open
`chrome://extensions`, turn on Developer mode and choose **Load unpacked**. To
update, replace the folder's contents and click **Reload**: the extension ID
and your settings stay the same. Removing the extension deletes its settings
and whitelist, so export them first.

## Development

The code lives in [`source/`](source); run all commands there. Requirements:
Node.js `^22.13.0` or `>=24`, npm 10 or later.

```shell
cd source
npm install
npm run dev        # development server; load dist/chrome as unpacked
npm test           # unit tests
npm run lint
npm run compile    # build dist/chrome
npm run package    # zip dist/chrome into builds/
npm run build      # compile and package
```

End-to-end tests: see [`source/e2e/README.md`](source/e2e/README.md). The
icons in `source/extension/icons` are generated by `python3 tools/icons/generate.py` (needs
`rsvg-convert`). The private key that matches the manifest `key` is not in
the repository; it is only needed to pack a `.crx` with the same ID.

Every push to `main` runs the tests, the linter and the build on GitHub
Actions and publishes the packed extension as the release `v<version>`
(the version in `source/package.json`). A push that keeps the version republishes
that release on the new commit.
