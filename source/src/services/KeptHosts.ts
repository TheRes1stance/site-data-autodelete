/**
 * Copyright (c) 2020-2022 Kenneth Tran and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import browser from 'webextension-polyfill';
import { SettingID } from '../typings/Enums';
import type { State } from '../redux/Store';
import { cadLog, getHostname, returnMatchedExpressionObject } from './Libs';

/**
 * Remembers hostnames of whitelisted sites that were actually visited, e.g.
 * mail.example.com for "*.example.com". Chrome's "delete everything except"
 * cleanup takes exact origins, not patterns, so these are the subdomains it
 * keeps on top of the ones it can derive from the expressions themselves.
 *
 * Only whitelisted hostnames are stored, never the general browsing history.
 */
export const KEPT_HOSTS_STORAGE_KEY = 'keptHosts';

/** Hosts are dropped after this long without a visit. */
const MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;

const MAX_HOSTS = 3000;

/** Re-save a known host at most this often. */
const REFRESH_MS = 24 * 60 * 60 * 1000;

/** Whitelisted hostnames that were visited, with the time of the last visit. */
export const getKeptHosts = async (): Promise<Record<string, number>> => {
  const stored = await browser.storage.local.get(KEPT_HOSTS_STORAGE_KEY);
  return (stored[KEPT_HOSTS_STORAGE_KEY] as Record<string, number>) || {};
};

/** Records the tab's hostname if the tab's site is on the whitelist. */
export const recordKeptHost = async (
  state: State,
  tab: browser.Tabs.Tab,
): Promise<void> => {
  if (!tab.url || !/^https?:/.test(tab.url)) return;
  const hostname = getHostname(tab.url);
  if (!hostname) return;
  if (!returnMatchedExpressionObject(state, hostname)) return;

  const hosts = await getKeptHosts();
  const now = Date.now();
  if (hosts[hostname] && now - hosts[hostname] < REFRESH_MS) {
    return;
  }
  hosts[hostname] = now;
  const kept = Object.entries(hosts)
    .filter(([, seen]) => now - seen < MAX_AGE_MS)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_HOSTS);
  await browser.storage.local.set({
    [KEPT_HOSTS_STORAGE_KEY]: Object.fromEntries(kept),
  });
  cadLog(
    {
      msg: `KeptHosts.recordKeptHost: remembered whitelisted host ${hostname}.`,
    },
    state.settings[SettingID.DEBUG_MODE]?.value === true,
  );
};
