# Changelog

## 4.4.1

- Light theme only: removed the dark theme, the theme setting and the popup's theme button; native controls such as scrollbars stay light too.
- The settings pages use the full window width. Settings groups sit in two columns on wide screens, and expression options flow into columns instead of one long list.
- Long expressions such as local file paths wrap instead of scrolling sideways.

## 4.4.0

- New icon: a web page breaking up into pixels. The toolbar icon now has 16, 32 and 48 px versions for every state (normal, greylist, not on a list, automatic cleaning off), so it is sharp in the toolbar.
- The "?" next to each setting shows a short explanation on hover or keyboard focus instead of opening the old project's documentation. "How do Expressions work?" shows the expression syntax the same way.

## 4.3.0

- Renamed to **Site Data AutoDelete**.
- Removed the Welcome page, release notes and the "show popup on new version" setting; the cookie counters moved to About.
- Removed links to the old project's issue tracker, store pages and translation site.
- Kept only the English and Russian translations.

## 4.2.2

- Added a theme setting (System, Light, Dark) and a theme toggle in the popup header (removed again in 4.4.1).
- Neutral buttons throughout; the popup uses switches for automatic cleaning and notifications.

## 4.2.1

- The Chrome extension ID is fixed by a key in the manifest (`bbnlkbmiapeafcefjamdpopkimfnmfnf`), so it no longer depends on the folder the extension is loaded from.

## 4.2.0

- New minimal look for the popup and settings.
- Fixed local files (`file://`) in the whitelist/greylist: popup entries were stored escaped and never matched. Folders, parent folders, file URLs and `*` wildcards now match, and paths may contain spaces.

## 4.1.0

- Targets Firefox 161 and Chrome 158; minimum versions are Firefox 140 (ESR) and Chrome 120.
- Firefox manifest declares `data_collection_permissions` and uses `options_ui`; `GECKO_ID` sets your own add-on ID at build time.
- Added Cache Storage (Cache API) and file system (incl. Origin Private File System) cleanup for Chromium browsers.
- Chromium removes third-party (partitioned) storage embedded in a closed site together with the site's own data.
- Fixed: Firefox localStorage and IndexedDB cleanup is limited to the container whose tab was closed; HTTP cache and service workers are skipped while the site is open in any container.
- Fixed: cleaning Chrome incognito cookies no longer removes the regular profile's site data.
- Removed the Plugin Data option (no longer supported by either browser).

Earlier versions: see [Cookie-AutoDelete-MV3](https://github.com/median-dxz/Cookie-AutoDelete-MV3/releases) and [Cookie AutoDelete](https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/releases).
