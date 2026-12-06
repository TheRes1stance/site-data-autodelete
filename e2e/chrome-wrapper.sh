#!/bin/bash
# Starts Chrome with Playwright's arguments, minus Playwright's
# ThirdPartyStoragePartitioning opt-out, so that third-party iframes get
# partitioned storage as they do in a normal browser.
chrome="${CHROME:-/usr/bin/google-chrome}"
args=()
for a in "$@"; do
  if [[ "$a" == --disable-features=* ]]; then
    a="${a//ThirdPartyStoragePartitioning,/}"
    a="${a//,ThirdPartyStoragePartitioning/}"
  fi
  args+=("$a")
done
exec "$chrome" "${args[@]}"
