/**
 * Copyright (c) 2017-2022 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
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

import type {
  CookiePropertiesCleanup,
  CleanupPropertiesInternal,
  CleanReasonObject,
  ActivityLog,
  CleanupProperties,
} from '../typings/Cleanup';
import {
  SettingID,
  OpenTabStatus,
  ReasonClean,
  ReasonKeep,
} from '../typings/Enums';
import browser from 'webextension-polyfill';

import {
  isMarkerCookie,
  cadLog,
  extractMainDomain,
  getHostname,
  getSetting,
  isAWebpage,
  prepareCleanupDomains,
  prepareCookieDomain,
  returnMatchedExpressionObject,
  showNotification,
  siteDataToBrowser,
  SITEDATATYPES,
  sleep,
  throwErrorNotification,
  trimDot,
  WHITELIST_ID,
} from './Libs';
import type { State } from '../redux/Store';
import type { SiteDataType } from '../typings/Enums';
import { createAsyncThunk } from '@reduxjs/toolkit';
import { getKeptHosts } from './KeptHosts';

/** Prepare a cookie for deletion */
export const prepareCookie = (
  cookie: browser.Cookies.Cookie,
  debug = false,
): CookiePropertiesCleanup => {
  const cookieProperties: CookiePropertiesCleanup = {
    ...cookie,
    hostname: '',
    mainDomain: '',
    preparedCookieDomain: prepareCookieDomain(cookie),
    ...(cookie.partitionKey?.topLevelSite && {
      partitionDomain:
        getHostname(cookie.partitionKey.topLevelSite) || undefined,
    }),
  };
  if (cookieProperties.preparedCookieDomain.startsWith('file:')) {
    cookieProperties.hostname = cookieProperties.preparedCookieDomain;
    cookieProperties.mainDomain = cookieProperties.preparedCookieDomain;
  } else {
    cookieProperties.hostname = getHostname(
      cookieProperties.preparedCookieDomain,
    );
    cookieProperties.mainDomain = extractMainDomain(cookieProperties.hostname);
  }
  cadLog(
    {
      msg: 'CleanupService.prepareCookie: results',
      x: {
        domain: cookie.domain,
        path: cookie.path,
        preparedCookieDomain: cookieProperties.preparedCookieDomain,
        mainDomain: cookieProperties.mainDomain,
        hostname: cookieProperties.hostname,
        partitionDomain: cookieProperties.partitionDomain,
      },
    },
    debug,
  );
  return cookieProperties;
};

/**
 * Decides whether a cookie gets removed. Whitelisted sites keep everything;
 * a partitioned cookie is kept only if both its site and the top-level site
 * it was set under are whitelisted. Expired cookies go when "Clean All
 * Expired Cookies" is on.
 */
export const isSafeToClean = (
  state: State,
  cookieProperties: CookiePropertiesCleanup,
  cleanupProperties: CleanupPropertiesInternal,
): CleanReasonObject => {
  const debug = getSetting(state, SettingID.DEBUG_MODE) as boolean;
  const {
    mainDomain,
    storeId,
    hostname,
    name,
    expirationDate,
    session,
    partitionDomain,
  } = cookieProperties;
  const partialCookieInfo = {
    mainDomain,
    storeId,
    hostname,
    name,
    expirationDate,
    session,
    partitionDomain,
  };
  const { openTabDomains, ignoreOpenTabs } = cleanupProperties;
  const openTabStatus = ignoreOpenTabs
    ? OpenTabStatus.TabsWereIgnored
    : OpenTabStatus.TabsWasNotIgnored;
  cadLog(
    {
      msg: 'CleanupService.isSafeToClean:  Properties Debug',
      x: { partialCookieInfo, cleanupProperties, openTabStatus },
    },
    debug,
  );

  // Tests if the main domain (or partition domain if partitioned) is open in that cookie store
  const activeTabDomain = partitionDomain || mainDomain;
  if (
    openTabDomains[storeId] &&
    openTabDomains[storeId].includes(activeTabDomain)
  ) {
    cadLog(
      {
        msg: `CleanupService.isSafeToClean:  ${activeTabDomain} found in openTabsDomain[${storeId}] - not cleaning.`,
        x: { partialCookieInfo, openTabsInStoreId: openTabDomains[storeId] },
      },
      debug,
    );
    return {
      cached: false,
      cleanCookie: false,
      cookie: cookieProperties,
      openTabStatus,
      reason: ReasonKeep.OpenTabs,
    };
  }

  const hostMatchedExpression = returnMatchedExpressionObject(state, hostname);
  const partitionMatchedExpression = partitionDomain
    ? returnMatchedExpressionObject(state, partitionDomain)
    : undefined;
  const whitelisted = Boolean(
    hostMatchedExpression && (!partitionDomain || partitionMatchedExpression),
  );

  // Check if cookie is expired.
  if (getSetting(state, SettingID.CLEAN_EXPIRED) as boolean) {
    const now = Math.ceil(Date.now() / 1000);
    if (expirationDate && expirationDate < now) {
      cadLog(
        {
          msg: `CleanupService.isSafeToClean:  Cookie Expired since ${expirationDate}.  Date.now is ${now}`,
          x: partialCookieInfo,
        },
        debug,
      );
      return {
        cached: false,
        cleanCookie: true,
        cookie: cookieProperties,
        expression: hostMatchedExpression,
        openTabStatus,
        reason: ReasonClean.ExpiredCookie,
      };
    }
  }

  if (!whitelisted) {
    cadLog(
      {
        msg: 'CleanupService.isSafeToClean:  not whitelisted.  Safe to Clean.',
        x: {
          partialCookieInfo,
          hostMatchedExpression,
          partitionMatchedExpression,
        },
      },
      debug,
    );
    return {
      cached: false,
      cleanCookie: true,
      cookie: cookieProperties,
      expression: hostMatchedExpression,
      openTabStatus,
      reason: isMarkerCookie(name)
        ? ReasonClean.CADSiteDataCookie
        : ReasonClean.NoMatchedExpression,
    };
  }
  cadLog(
    {
      msg: 'CleanupService.isSafeToClean:  Whitelisted.  Cookie stays!',
      x: { partialCookieInfo, hostMatchedExpression },
    },
    debug,
  );
  return {
    cached: false,
    cleanCookie: false,
    cookie: cookieProperties,
    expression: hostMatchedExpression,
    openTabStatus,
    reason: ReasonKeep.MatchedExpression,
  };
};

/** Clean cookies */
export const cleanCookies = async (
  state: State,
  markedForDeletion: CleanReasonObject[],
): Promise<void> => {
  const promiseArr: Promise<browser.Cookies.RemoveCallbackDetailsType | null>[] =
    [];
  markedForDeletion.forEach((obj) => {
    const cookieProperties = obj.cookie;
    const cookieRemove: browser.Cookies.RemoveDetailsType = {
      storeId: cookieProperties.storeId,
      name: cookieProperties.name,
      url: cookieProperties.preparedCookieDomain,
      ...(cookieProperties.partitionKey && {
        partitionKey: cookieProperties.partitionKey,
      }),
    };

    cadLog(
      {
        msg: 'CleanupService.cleanCookies: Cookie being removed through browser.cookies.remove via Promises:',
        x: cookieRemove,
      },
      getSetting(state, SettingID.DEBUG_MODE) as boolean,
    );
    const promise = browser.cookies.remove(cookieRemove);
    promiseArr.push(promise);
  });

  const results = await Promise.allSettled(promiseArr);
  const failures = results.filter(
    (result): result is PromiseRejectedResult => result.status === 'rejected',
  );

  if (failures.length === 1) {
    throw failures[0].reason;
  } else if (failures.length > 0) {
    throw new AggregateError(
      failures.map((failure) => failure.reason),
      'Failed to remove one or more cookies.',
    );
  }
};

// Cleanup of all cookies for domain.
export const clearCookiesForThisDomain = createAsyncThunk(
  'service/cleanup/clearCookiesForThisDomain',
  async (tab: browser.Tabs.Tab, { getState }) => {
    const state = getState() as State;
    const hostname = getHostname(tab.url);
    const getCookies = await browser.cookies.getAll({
      domain: hostname,
      partitionKey: {},
    });
    // Filter out our own marker cookie that triggers site data cleanup
    const cookies = getCookies.filter((c) => !isMarkerCookie(c.name));

    if (cookies.length > 0) {
      let cookieDeletedCount = 0;
      for (const cookie of cookies) {
        const r = await browser.cookies.remove({
          name: cookie.name,
          storeId: cookie.storeId,
          url: prepareCookieDomain(cookie),
          ...(cookie.partitionKey && {
            partitionKey: cookie.partitionKey,
          }),
        });
        if (r) cookieDeletedCount += 1;
      }
      showNotification(
        {
          duration: getSetting(state, SettingID.NOTIFY_DURATION) as number,
          msg: `${browser.i18n.getMessage('manualCleanSuccess', [
            browser.i18n.getMessage('cookiesText'),
            hostname,
          ])}\n${browser.i18n.getMessage('manualCleanRemoved', [
            cookieDeletedCount.toString(),
            cookies.length.toString(),
          ])}`,
        },
        getSetting(state, SettingID.NOTIFY_MANUAL) as boolean,
      );

      return cookieDeletedCount > 0;
    }

    showNotification(
      {
        duration: getSetting(state, SettingID.NOTIFY_DURATION) as number,
        msg: `${browser.i18n.getMessage('manualCleanNothing', [
          browser.i18n.getMessage('cookiesText'),
          hostname,
        ])}`,
      },
      getSetting(state, SettingID.NOTIFY_MANUAL) as boolean,
    );

    return cookies.length > 0;
  },
);

async function getCurrentTab(): Promise<browser.Tabs.Tab | undefined> {
  const queryOptions = { active: true, lastFocusedWindow: true };

  // `tab` will either be a `tabs.Tab` instance or `undefined`.
  let [tab] = (await browser.tabs.query(queryOptions)) as [
    browser.Tabs.Tab | undefined,
  ];

  if (browser.runtime.lastError) {
    // eslint-disable-next-line no-console
    console.error(browser.runtime.lastError);
    tab = undefined;
  }

  return tab;
}

interface ClearLocalStorageResult {
  local: number;
  session: number;
}

export const clearLocalStorageForThisDomain = createAsyncThunk(
  'service/cleanup/clearLocalStorageForThisDomain',
  async (tab: browser.Tabs.Tab, { getState }) => {
    const state = getState() as State;

    // Runs in the page, so it also clears sessionStorage.
    function cleanLocalStorage() {
      const cad_r = {
        local: window.localStorage.length,
        session: window.sessionStorage.length,
      };
      window.localStorage.clear();
      window.sessionStorage.clear();
      return cad_r;
    }

    try {
      let local = 0;
      let session = 0;

      if (tab.id === undefined) {
        const currentTab = await getCurrentTab();
        if (!currentTab || currentTab.id === undefined) {
          throw new Error(
            `ClearLocalStorageForThisDomain: ManualCleanNoTabFound`,
          );
        }
        tab = currentTab;
      }

      const result = await browser.scripting.executeScript({
        target: {
          tabId: tab.id!,
          allFrames: true,
        },
        func: cleanLocalStorage,
      });

      result.forEach((injectionResult) => {
        const result = injectionResult.result as ClearLocalStorageResult;
        local += result.local;
        session += result.session;
      });

      showNotification(
        {
          duration: getSetting(state, SettingID.NOTIFY_DURATION) as number,
          msg: `${browser.i18n.getMessage('manualCleanSuccess', [
            browser.i18n.getMessage('localStorageText'),
            getHostname(tab.url),
          ])}\n${browser.i18n.getMessage('removeStorageCount', [
            local.toString(),
            browser.i18n.getMessage('localStorageText'),
          ])}\n${browser.i18n.getMessage('removeStorageCount', [
            session.toString(),
            browser.i18n.getMessage('sessionStorageText'),
          ])}`,
        },
        getSetting(state, SettingID.NOTIFY_MANUAL) as boolean,
      );
      return true;
    } catch (e: unknown) {
      if (e instanceof Error) {
        throwErrorNotification(
          e,
          getSetting(state, SettingID.NOTIFY_DURATION) as number,
        );
      }
      await sleep(750);
      showNotification({
        duration: getSetting(state, SettingID.NOTIFY_DURATION) as number,
        msg: `${browser.i18n.getMessage('manualCleanNothing', [
          browser.i18n.getMessage('localStorageText'),
          getHostname(tab.url),
        ])}`,
      });
      return false;
    }
  },
);

/** Removes every site data type of a site (from the popup). */
export const clearSiteDataForThisDomain = createAsyncThunk(
  'service/cleanup/clearSiteDataForThisDomain',
  async (payload: { hostname: string }, { getState }) => {
    const { hostname } = payload;
    const state = getState() as State;
    if (hostname.trim() === '') return false;
    const debug = getSetting(state, SettingID.DEBUG_MODE) as boolean;
    cadLog(
      {
        msg: `CleanupService.clearSiteDataForThisDomain: Received clean request for ${hostname}.`,
      },
      debug,
    );
    const domains = prepareCleanupDomains(hostname);
    const removed = await removeSiteData(state, SITEDATATYPES, domains, debug);
    showNotification(
      {
        duration: getSetting(state, SettingID.NOTIFY_DURATION) as number,
        msg: browser.i18n.getMessage('activityLogSiteDataDomainsText', [
          browser.i18n.getMessage('siteDataText'),
          domains.join(', '),
        ]),
        title: browser.i18n.getMessage('notificationTitleSiteData'),
      },
      removed && (getSetting(state, SettingID.NOTIFY_MANUAL) as boolean),
    );
    return removed;
  },
);

/** The DataTypeSet for chrome.browsingData.remove. */
const toDataTypeSet = (types: SiteDataType[]) =>
  Object.fromEntries(
    types.map((sd) => [siteDataToBrowser(sd), true]),
  ) as browser.BrowsingData.DataTypeSet;

/**
 * Removes the given site data types for the given origins. Errors are logged
 * and shown as a notification.
 */
export const removeSiteData = async (
  state: State,
  types: SiteDataType[],
  origins: string[],
  debug: boolean,
): Promise<boolean> => {
  cadLog(
    {
      msg: `CleanupService.removeSiteData: Cleanup of ${types.join(', ')}:`,
      x: origins,
    },
    debug,
  );
  try {
    await browser.browsingData.remove(
      { origins } as browser.BrowsingData.RemovalOptions,
      toDataTypeSet(types),
    );
    return true;
  } catch (e: unknown) {
    cadLog(
      {
        msg: 'CleanupService.removeSiteData:  browser.browsingData.remove returned an error:',
        type: 'error',
        x: e,
      },
      debug,
    );
    if (e instanceof Error) {
      throwErrorNotification(
        e,
        getSetting(state, SettingID.NOTIFY_DURATION) as number,
      );
    }
    return false;
  }
};

/**
 * Removes the site data of the sites whose cookies were cleaned (and whose
 * own host is not whitelisted). Returns the cleaned domains for each type.
 * @param storeId Cookie store the clean reason objects came from.
 */
export const otherBrowsingDataCleanup = async (
  state: State,
  isSafeToCleanObjects: CleanReasonObject[],
  storeId?: string,
): Promise<ActivityLog['browsingDataCleanup']> => {
  const debug = getSetting(state, SettingID.DEBUG_MODE) as boolean;
  const result: ActivityLog['browsingDataCleanup'] = {};
  // chrome.browsingData only reaches the regular profile. Incognito site
  // data lives in memory and goes away with the incognito session, so
  // cleaning incognito cookies must not wipe the regular profile's copy.
  if (storeId !== undefined && storeId !== '0') return result;

  const domains = [
    ...new Set(
      isSafeToCleanObjects
        .filter(
          (obj) =>
            filterSiteData(obj, debug) && obj.cookie.domain.trim() !== '',
        )
        .map((obj) => obj.cookie.domain),
    ),
  ];
  if (domains.length === 0) return result;
  const origins = [
    ...new Set(domains.flatMap((d) => prepareCleanupDomains(d))),
  ];
  if (await removeSiteData(state, SITEDATATYPES, origins, debug)) {
    for (const sd of SITEDATATYPES) result[sd] = domains;
  }
  return result;
};

/**
 * True if the site data of the cookie's site should go: its cookie was
 * cleaned, its own host is not whitelisted and no open tab protects it.
 */
export const filterSiteData = (
  obj: CleanReasonObject,
  debug = false,
): boolean => {
  const r =
    obj.cleanCookie &&
    obj.reason !== ReasonKeep.OpenTabs &&
    obj.expression === undefined &&
    obj.cookie.hostname.trim() !== '';
  cadLog(
    {
      msg: `CleanupService.filterSiteData: returned ${r} for ${obj.cookie.hostname}`,
    },
    debug,
  );
  return r;
};

/**
 * Main domains of all open tabs, grouped by cookie store ('0' regular, '1'
 * incognito), to keep their cookies. Empty if open tabs are ignored.
 */
export const returnOpenTabDomains = async (
  ignoreOpenTabs: boolean,
): Promise<Record<string, string[]>> => {
  if (ignoreOpenTabs) {
    return {};
  }
  const tabs = await browser.tabs.query({
    windowType: 'normal',
  });
  const openTabs: { [k: string]: Set<string> } = {};
  for (const tab of tabs) {
    if (isAWebpage(tab.url)) {
      const cookieStoreId = tab.incognito ? '1' : '0';
      if (!openTabs[cookieStoreId]) {
        openTabs[cookieStoreId] = new Set<string>();
      }
      openTabs[cookieStoreId].add(extractMainDomain(getHostname(tab.url)));
    }
  }
  const openTabsArray: { [k: string]: string[] } = {};
  for (const id of Object.keys(openTabs)) {
    openTabsArray[id] = Array.from(openTabs[id]);
  }
  return openTabsArray;
};

/** Main function for cookie cleanup. Returns a list of domains that cookies and other site data were deleted from */
export const cleanCookiesOperation = async (
  state: State,
  cleanupProperties: CleanupProperties = {
    ignoreOpenTabs: false,
  },
) => {
  const debug = getSetting(state, SettingID.DEBUG_MODE) as boolean;
  const deletedSiteDataArrays: ActivityLog['browsingDataCleanup'] = {};
  const setOfDeletedDomainCookies = new Set<string>();
  const cachedResults: Required<
    Omit<ActivityLog, 'trigger' | 'siteDataAllExceptWhitelist'>
  > &
    Pick<ActivityLog, 'trigger'> = {
    id: 'test',
    dateTime: new Date().toString(),
    recentlyCleaned: 0,
    storeIds: {},
    browsingDataCleanup: {},
    siteDataCleaned: false,
    trigger: cleanupProperties.trigger,
  };
  // Don't log what was cleaned in incognito.
  const storesIdsToScrub = ['1'];
  const openTabDomains = await returnOpenTabDomains(
    cleanupProperties.ignoreOpenTabs,
  );
  const newCleanupProperties: CleanupPropertiesInternal = {
    ...cleanupProperties,
    openTabDomains,
  };

  const cookieStoreIds = new Set<string>(['0']);
  if (await browser.extension.isAllowedIncognitoAccess()) {
    cookieStoreIds.add('1');
  }
  for (const store of (await browser.cookies.getAllCookieStores()) || []) {
    cookieStoreIds.add(store.id);
  }

  // Clean for each cookieStore jar
  for (const id of cookieStoreIds) {
    let cookies: browser.Cookies.Cookie[] = [];
    try {
      cookies = await browser.cookies.getAll({
        storeId: id,
        partitionKey: {},
      });
    } catch (e: unknown) {
      if (e instanceof Error) {
        cadLog(
          {
            msg: `CleanupService.cleanCookiesOperation:  browser.cookies.getAll for id: ${id} threw an error.`,
            type: 'error',
            x: e.message,
          },
          true,
        );
      }
    }

    // No cookies from specified container.  Skip rest of cleanup.
    if (!cookies || cookies.length === 0) continue;

    const isSafeToCleanObjects = cookies.map((cookie) => {
      return isSafeToClean(
        state,
        prepareCookie(cookie, debug),
        newCleanupProperties,
      );
    });

    if (debug) {
      // We need deep copying object to as to not change actual cookies
      const sanitized: CleanReasonObject[] = isSafeToCleanObjects.map((obj) => {
        return {
          ...obj,
          cookie: {
            ...obj.cookie,
            value: '***',
          },
        };
      });
      cadLog(
        {
          msg: 'CleanupService.cleanCookiesOperation:  isSafeToCleanObjects Result',
          x: sanitized,
        },
        debug,
      );
    }

    const markedForDeletion = isSafeToCleanObjects.filter((obj) => {
      const r = obj.cleanCookie && obj.cookie.hostname.trim() !== '';
      cadLog(
        {
          msg: `CleanupService.cleanCookiesOperation: Clean Cookies returned ${r} for ${obj.cookie.hostname}`,
        },
        debug,
      );
      return r;
    });

    if (debug) {
      // We need deep copying object to as to not change actual cookies
      const sanitized: CleanReasonObject[] = markedForDeletion.map((obj) => {
        return {
          ...obj,
          cookie: {
            ...obj.cookie,
            value: '***',
          },
        };
      });
      cadLog(
        {
          msg: 'CleanupService.cleanCookiesOperation:  Cookies markedForDeletion Result',
          x: sanitized,
        },
        debug,
      );
    }

    try {
      await cleanCookies(state, markedForDeletion);
    } catch (e: unknown) {
      cadLog(
        {
          type: 'error',
          x: e,
        },
        true,
      );
      if (e instanceof Error) {
        throwErrorNotification(
          e,
          getSetting(state, SettingID.NOTIFY_DURATION) as number,
        );
      }
    }

    // Leave our own marker cookie out of the log and counts.
    const removedCookies = markedForDeletion.filter((c) => {
      return !isMarkerCookie(c.cookie.name);
    });

    if (removedCookies.length !== 0) {
      cachedResults.storeIds[id] = removedCookies;
    }
    cachedResults.recentlyCleaned += removedCookies.length;
    // Incognito sites are counted but not named.
    if (!storesIdsToScrub.includes(id)) {
      removedCookies.forEach((obj) => {
        setOfDeletedDomainCookies.add(obj.cookie.hostname);
      });
    }

    // Handle all other browsingData cleanups.
    const storeResults = await otherBrowsingDataCleanup(
      state,
      isSafeToCleanObjects,
      id,
    );
    // Don't store domains for private browsing data
    if (storesIdsToScrub.includes(id) || !storeResults) continue;
    for (const sd of SITEDATATYPES) {
      if ((storeResults[sd] || []).length > 0) {
        cachedResults.siteDataCleaned = true;
        deletedSiteDataArrays[sd] = (deletedSiteDataArrays[sd] || []).concat(
          (storeResults[sd] as string[]).map((domain) => trimDot(domain)),
        );
      }
    }
  }

  for (const sd of SITEDATATYPES) {
    cachedResults.browsingDataCleanup[sd] = deletedSiteDataArrays[sd]
      ? Array.from(new Set(deletedSiteDataArrays[sd] as string[]))
      : [];
  }

  for (const id of storesIdsToScrub) {
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    delete cachedResults.storeIds[id];
  }

  return {
    cachedResults,
    setOfDeletedDomainCookies: Array.from(setOfDeletedDomainCookies),
  };
};

/**
 * Removes all site data of every site except whitelisted ones, including
 * sites the extension has never seen (it does not depend on cookies or
 * cleanup markers). Used by the browser start cleanup.
 *
 * Kept: hosts derived from whitelist entries (example.com and
 * www.example.com for "*.example.com"), whitelisted hosts visited before
 * (KeptHosts, which covers subdomains and patterns), all local files if any
 * file:// entry is whitelisted, and, unless ignoreOpenTabs is set, sites in
 * open tabs. Third-party storage embedded in a kept site is kept with it.
 */
export const cleanSiteDataExceptWhitelist = async (
  state: State,
  ignoreOpenTabs: boolean,
): Promise<ActivityLog['browsingDataCleanup']> => {
  const debug = getSetting(state, SettingID.DEBUG_MODE) as boolean;
  const result: ActivityLog['browsingDataCleanup'] = {};

  const hosts = new Set<string>();
  // getHostname drops "www.", so keep both forms.
  const addHost = (h: string) => {
    if (h === '') return;
    hosts.add(h);
    if (!h.startsWith('www.')) hosts.add(`www.${h}`);
  };
  let keepFiles = false;
  for (const exp of state.lists[WHITELIST_ID] ?? []) {
    const e = exp.expression.trim();
    if (e.startsWith('file:')) {
      keepFiles = true;
      continue;
    }
    if (e.startsWith('/') && e.endsWith('/')) continue; // RegExp: via KeptHosts
    const base = e.replace(/^\*\./, '');
    if (base.includes('*')) continue; // other wildcards: via KeptHosts
    addHost(base);
  }
  for (const host of Object.keys(await getKeptHosts())) {
    if (returnMatchedExpressionObject(state, host)) addHost(host);
  }
  if (!ignoreOpenTabs) {
    for (const tab of await browser.tabs.query({})) {
      if (tab.incognito === true) continue;
      const url = tab.url ?? '';
      if (url.startsWith('file:')) keepFiles = true;
      else if (/^https?:/.test(url)) addHost(getHostname(url));
    }
  }
  const origins = [...hosts].flatMap((h) => [`http://${h}`, `https://${h}`]);
  if (keepFiles) origins.push('file://');
  cadLog(
    {
      msg: `CleanupService.cleanSiteDataExceptWhitelist: removing site data of all sites except ${hosts.size} hosts${keepFiles ? ' and local files' : ''}.`,
      x: [...hosts],
    },
    debug,
  );
  try {
    await browser.browsingData.remove(
      (origins.length > 0
        ? { excludeOrigins: origins }
        : {}) as browser.BrowsingData.RemovalOptions,
      toDataTypeSet(SITEDATATYPES),
    );
    const label = [browser.i18n.getMessage('allSitesExceptWhitelistText')];
    for (const sd of SITEDATATYPES) result[sd] = label;
  } catch (e) {
    cadLog(
      {
        msg: 'CleanupService.cleanSiteDataExceptWhitelist: failed.',
        type: 'error',
        x: e,
      },
      debug,
    );
  }
  return result;
};
