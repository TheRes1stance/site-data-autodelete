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
  ListType,
  SiteDataType,
  OpenTabStatus,
  ReasonClean,
  ReasonKeep,
  BrowserName,
} from '../typings/Enums';
import browser from 'webextension-polyfill';

import {
  CADCOOKIENAME,
  cadLog,
  extractMainDomain,
  getHostname,
  FIREFOX_STOREID_SCOPED_SITEDATATYPES,
  getSetting,
  getSupportedSiteDataTypes,
  isAWebpage,
  isFirefox,
  prepareCleanupDomains,
  prepareCookieDomain,
  returnMatchedExpressionObject,
  returnOptionalCookieAPIAttributes,
  showNotification,
  siteDataSettingID,
  siteDataToBrowser,
  SITEDATATYPES,
  sleep,
  throwErrorNotification,
  toFirefoxCookieStoreId,
  trimDot,
  undefinedIsTrue,
  usesOriginsForSiteData,
} from './Libs';
import type { State } from '../redux/Store';
import { browserDetect } from '../utils/BrowserDetect';
import { createAsyncThunk } from '@reduxjs/toolkit';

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

/** Returns an object representing the cookie with internal flags */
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
    firstPartyDomain,
    session,
    partitionDomain,
  } = cookieProperties;
  const partialCookieInfo = {
    mainDomain,
    storeId,
    hostname,
    name,
    expirationDate,
    firstPartyDomain,
    session,
    partitionDomain,
  };
  const { greyCleanup, openTabDomains, ignoreOpenTabs } = cleanupProperties;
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

  // Tests if the main domain (or partition domain if partitioned) is open on that specific storeId/container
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

  // Checks the list for the first available match
  const hostMatchedExpression = returnMatchedExpressionObject(
    state,
    storeId,
    hostname,
  );
  const partitionMatchedExpression = partitionDomain
    ? returnMatchedExpressionObject(state, storeId, partitionDomain)
    : undefined;
  const allRequiredDomainsMatched = Boolean(
    hostMatchedExpression && (!partitionDomain || partitionMatchedExpression),
  );

  // Internal CAD Cookie Checks
  if (
    hostMatchedExpression &&
    cookieProperties.name === CADCOOKIENAME &&
    (hostMatchedExpression.listType === ListType.WHITE ||
      (hostMatchedExpression.listType === ListType.GREY &&
        (greyCleanup ||
          (hostMatchedExpression.cleanSiteData &&
            hostMatchedExpression.cleanSiteData.length !== 0))))
  ) {
    cadLog(
      {
        msg: 'CleanupService.isSafeToClean:  Internal CAD Cookie.  Removing Cookie to trigger browsingData cleanups.',
        x: {
          partialCookieInfo,
          cleanSiteData: hostMatchedExpression.cleanSiteData,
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
      reason: greyCleanup
        ? ReasonClean.CADSiteDataCookieRestart
        : ReasonClean.CADSiteDataCookie,
    };
  }

  // Check if cookie is expired.
  if (getSetting(state, SettingID.CLEAN_EXPIRED) as boolean) {
    const now = Math.ceil(Date.now() / 1000);
    if (expirationDate && expirationDate < now) {
      cadLog(
        {
          msg: `CleanupService.isSafeToClean:  Cookie Expired since ${expirationDate}.  Date.now is ${now}`,
          x: {
            partialCookieInfo,
            cleanSiteData: hostMatchedExpression?.cleanSiteData,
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
        reason: greyCleanup
          ? ReasonClean.ExpiredCookieRestart
          : ReasonClean.ExpiredCookie,
      };
    }
  }

  // Startup cleanup checks
  if (greyCleanup) {
    if (!allRequiredDomainsMatched) {
      cadLog(
        {
          msg: 'CleanupService.isSafeToClean:  unmatched and greyCleanup.  Safe to Clean',
          x: partialCookieInfo,
        },
        debug,
      );
      return {
        cached: false,
        cleanCookie: true,
        cookie: cookieProperties,
        expression: hostMatchedExpression || partitionMatchedExpression,
        openTabStatus,
        reason: ReasonClean.StartupNoMatchedExpression,
      };
    }

    const hostIsGrey =
      hostMatchedExpression?.listType === ListType.GREY &&
      // Tests the cleanAllCookies flag and if it doesn't include that name or if there is no cookieNames
      (undefinedIsTrue(hostMatchedExpression.cleanAllCookies) ||
        (hostMatchedExpression.cookieNames &&
          !hostMatchedExpression.cookieNames.includes(cookieProperties.name)));
    const partitionIsGrey =
      partitionMatchedExpression?.listType === ListType.GREY;

    if (hostIsGrey || partitionIsGrey) {
      cadLog(
        {
          msg: 'CleanupService.isSafeToClean:  greyCleanup - matching Expression and cookie name was unchecked or partition was grey.  Safe to Clean.',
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
        reason: ReasonClean.StartupCleanupAndGreyList,
      };
    }
  }

  // Normal cleanup checks
  if (!allRequiredDomainsMatched) {
    cadLog(
      {
        msg: 'CleanupService.isSafeToClean:  unmatched Expression.  Safe to Clean.',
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
      expression: hostMatchedExpression || partitionMatchedExpression,
      openTabStatus,
      reason: ReasonClean.NoMatchedExpression,
    };
  }
  if (
    hostMatchedExpression &&
    !undefinedIsTrue(hostMatchedExpression.cleanAllCookies) &&
    hostMatchedExpression.cookieNames &&
    !hostMatchedExpression.cookieNames.includes(cookieProperties.name)
  ) {
    cadLog(
      {
        msg: 'CleanupService.isSafeToClean:  matched Expression but unchecked cookie name.  Safe to Clean.',
        x: { partialCookieInfo, hostMatchedExpression },
      },
      debug,
    );
    return {
      cached: false,
      cleanCookie: true,
      cookie: cookieProperties,
      expression: hostMatchedExpression,
      openTabStatus,
      reason: ReasonClean.MatchedExpressionButNoCookieName,
    };
  }
  cadLog(
    {
      msg: 'CleanupService.isSafeToClean:  Matched Expression and cookie name.  Cookie stays!',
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
  const firefox = isFirefox(state.cache);
  markedForDeletion.forEach((obj) => {
    const cookieProperties = obj.cookie;
    const cookieRemove = returnOptionalCookieAPIAttributes(firefox, {
      firstPartyDomain: cookieProperties.firstPartyDomain,
      storeId: cookieProperties.storeId,
      name: cookieProperties.name,
      url: cookieProperties.preparedCookieDomain,
      ...(cookieProperties.partitionKey && {
        partitionKey: cookieProperties.partitionKey,
      }),
    } satisfies browser.Cookies.RemoveDetailsType);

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
    const firefox = isFirefox(state.cache);
    const getCookies = await browser.cookies.getAll(
      returnOptionalCookieAPIAttributes(firefox, {
        domain: hostname,
        storeId: tab.cookieStoreId,
        partitionKey: {},
      } satisfies browser.Cookies.GetAllDetailsType),
    );
    // Filter out our own CAD cookie that cleans up other Browsing Data
    const cookies = getCookies.filter((c) => c.name !== CADCOOKIENAME);

    if (cookies.length > 0) {
      let cookieDeletedCount = 0;
      for (const cookie of cookies) {
        const r = await browser.cookies.remove(
          returnOptionalCookieAPIAttributes(firefox, {
            firstPartyDomain: cookie.firstPartyDomain,
            name: cookie.name,
            storeId: cookie.storeId,
            url: prepareCookieDomain(cookie),
            ...(cookie.partitionKey && {
              partitionKey: cookie.partitionKey,
            }),
          } satisfies browser.Cookies.RemoveDetailsType),
        );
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

    // Using this method to ensure cross browser compatibility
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

export const clearSiteDataForThisDomain = createAsyncThunk(
  'service/cleanup/clearSiteDataForThisDomain',
  async (
    payload: {
      siteData: SiteDataType | 'All';
      hostname: string;
      /** Cookie store (container) of the tab the request came from. */
      storeId?: string;
    },
    { getState },
  ) => {
    const { siteData, hostname, storeId } = payload;
    const state = getState() as State;
    if (hostname.trim() === '') return false;
    const debug = getSetting(state, SettingID.DEBUG_MODE) as boolean;
    cadLog(
      {
        msg: `CleanupService.clearSiteDataForThisDomain: Received ${siteData} clean request for ${hostname}.`,
        x: { storeId },
      },
      debug,
    );
    const bName = state.cache.browserDetect || browserDetect();
    const domains = prepareCleanupDomains(hostname, bName);
    // Firefox can keep some types inside the tab's container.
    const scopedStoreId = (sd: SiteDataType): string | undefined =>
      bName === BrowserName.Firefox &&
      storeId &&
      FIREFOX_STOREID_SCOPED_SITEDATATYPES.includes(sd)
        ? toFirefoxCookieStoreId(storeId)
        : undefined;
    if (siteData === 'All') {
      const siteDataAll: string[] = [];
      for (const sd of getSupportedSiteDataTypes(state.cache)) {
        await removeSiteData(
          state,
          sd,
          bName,
          domains,
          debug,
          false,
          scopedStoreId(sd),
        );
        siteDataAll.push(
          browser.i18n.getMessage(`${siteDataToBrowser(sd)}Text`),
        );
      }
      // To consolidate the notification shown, we do it out here.
      showNotification(
        {
          duration: getSetting(state, SettingID.NOTIFY_DURATION) as number,
          msg: browser.i18n.getMessage('activityLogSiteDataDomainsText', [
            siteDataAll.join(', '),
            domains.join(', '),
          ]),
          title: browser.i18n.getMessage('notificationTitleSiteData'),
        },
        getSetting(state, SettingID.NOTIFY_MANUAL) as boolean,
      );
    } else {
      await removeSiteData(
        state,
        siteData,
        bName,
        domains,
        debug,
        true,
        scopedStoreId(siteData),
      );
    }
    return true;
  },
);

/**
 * Calls browser.browsingData.remove for one site data type and lets errors
 * through to the caller.
 */
const browsingDataRemove = async (
  siteData: SiteDataType,
  bName: BrowserName | string,
  domains: string[],
  cookieStoreId?: string,
): Promise<void> => {
  const listName = usesOriginsForSiteData(bName) ? 'origins' : 'hostnames';
  await browser.browsingData.remove(
    {
      [listName]: domains,
      ...(cookieStoreId && { cookieStoreId }),
    } as browser.BrowsingData.RemovalOptions,
    {
      [siteDataToBrowser(siteData)]: true,
    },
  );
};

export const removeSiteData = async (
  state: State,
  siteData: SiteDataType,
  bName: BrowserName = browserDetect(),
  domains: string[],
  debug: boolean,
  manual = false,
  cookieStoreId?: string,
): Promise<boolean> => {
  const listName = usesOriginsForSiteData(bName) ? 'origins' : 'hostnames';
  const sd = siteDataToBrowser(siteData);
  cadLog(
    {
      msg: `CleanupService.removeSiteData: Cleanup of ${listName} in ${bName} for ${sd}:`,
      x: { domains, cookieStoreId },
    },
    debug,
  );
  try {
    await browsingDataRemove(siteData, bName, domains, cookieStoreId);
    showNotification(
      {
        duration: getSetting(state, SettingID.NOTIFY_DURATION) as number,
        msg: browser.i18n.getMessage('activityLogSiteDataDomainsText', [
          browser.i18n.getMessage(`${sd}Text`),
          domains.join(', '),
        ]),
        title: browser.i18n.getMessage('notificationTitleSiteData'),
      },
      manual && (getSetting(state, SettingID.NOTIFY_MANUAL) as boolean),
    );
    return true;
  } catch (e: unknown) {
    cadLog(
      {
        msg: `CleanupService.removeSiteData:  browser.browsingData.remove of ${listName} for ${sd} returned an error:`,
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

/** Where a batch of site data cleanup applies. */
export interface SiteDataCleanupScope {
  /** Cookie store (container) the clean reason objects came from. */
  storeId?: string;
  /** Main domains with open tabs, keyed by cookie store. */
  openTabDomains?: Record<string, string[]>;
}

/** This will use the browsingData's hostname/origin attribute to delete any extra browsing data */
export const otherBrowsingDataCleanup = async (
  state: State,
  isSafeToCleanObjects: CleanReasonObject[],
  scope: SiteDataCleanupScope = {},
): Promise<ActivityLog['browsingDataCleanup']> => {
  const debug = getSetting(state, SettingID.DEBUG_MODE) as boolean;
  const browsingDataResult: ActivityLog['browsingDataCleanup'] = {};
  for (const siteData of getSupportedSiteDataTypes(state.cache)) {
    if (state.settings[siteDataSettingID(siteData)]?.value !== true) continue;
    browsingDataResult[siteData] = await cleanSiteData(
      state,
      siteData,
      isSafeToCleanObjects,
      state.cache.browserDetect,
      debug,
      scope,
    );
  }
  return browsingDataResult;
};

/**
 * Filters incoming objects with the site data to clean. (From Autoclean trigger)
 * @param state The State.
 * @param siteData The site data type
 * @param cleanReasonObjects Objects returned from isSafeToClean()
 * @param bName - Browser Name per browserDetect() function
 * @param debug True if debug mode.
 * @param scope Cookie store of the objects and the open tabs of every store.
 */
export const cleanSiteData = async (
  state: State,
  siteData: SiteDataType,
  cleanReasonObjects: CleanReasonObject[],
  bName: BrowserName = browserDetect(),
  debug: boolean,
  scope: SiteDataCleanupScope = {},
): Promise<string[]> => {
  const { storeId, openTabDomains = {} } = scope;

  // Chromium's browsingData only reaches the regular profile. Incognito site
  // data lives in memory and goes away with the incognito session, so cleaning
  // incognito cookies must not wipe the regular profile's copy of the site.
  if (
    usesOriginsForSiteData(bName) &&
    storeId !== undefined &&
    storeId !== '0'
  ) {
    return [];
  }

  const objects = cleanReasonObjects.filter(
    (obj) =>
      filterSiteData(obj, siteData, debug) && obj.cookie.domain.trim() !== '',
  );

  // Firefox can scope localStorage and IndexedDB to one container. Other
  // types are removed in every container, so skip sites that are still open
  // in any of them.
  const firefox = bName === BrowserName.Firefox;
  const scoped =
    firefox &&
    storeId !== undefined &&
    FIREFOX_STOREID_SCOPED_SITEDATATYPES.includes(siteData);
  const openAnywhere = new Set(Object.values(openTabDomains).flat());
  const notOpenAnywhere = (obj: CleanReasonObject) =>
    !openAnywhere.has(obj.cookie.mainDomain);

  const toDomains = (objs: CleanReasonObject[]) => [
    ...new Set(objs.map((o) => o.cookie.domain)),
  ];
  const toCleanList = (domains: string[]) => [
    ...new Set(domains.flatMap((d) => prepareCleanupDomains(d, bName))),
  ];

  const unscopedDomains = toDomains(
    firefox ? objects.filter(notOpenAnywhere) : objects,
  );

  if (scoped) {
    const domains = toDomains(objects);
    if (domains.length === 0) return [];
    const cookieStoreId = toFirefoxCookieStoreId(storeId);
    try {
      cadLog(
        {
          msg: `CleanupService.cleanSiteData: Cleanup of ${siteData} in container ${cookieStoreId}:`,
          x: domains,
        },
        debug,
      );
      await browsingDataRemove(
        siteData,
        bName,
        toCleanList(domains),
        cookieStoreId,
      );
      return domains;
    } catch (e: unknown) {
      // e.g. localStorage when dom.storage.next_gen is turned off.
      cadLog(
        {
          msg: `CleanupService.cleanSiteData: ${siteData} could not be limited to ${cookieStoreId}. Falling back to sites not open in any container.`,
          type: 'warn',
          x: e,
        },
        debug,
      );
    }
  }

  if (unscopedDomains.length === 0) return [];
  const r = await removeSiteData(
    state,
    siteData,
    bName,
    toCleanList(unscopedDomains),
    debug,
    false,
  );
  return r ? unscopedDomains : [];
};

/** Setup SiteData cleaning.  Undefined will not be cleaned. */
export const parseCleanSiteData = (bool?: boolean): boolean => {
  return bool === undefined ? false : bool;
};

/** Filter the deleted cookies from site data type */
export const filterSiteData = (
  obj: CleanReasonObject,
  siteData: SiteDataType,
  debug = false,
): boolean => {
  const notProtectedByOpenTab = obj.reason !== ReasonKeep.OpenTabs;
  const notInAnyLists =
    obj.reason === ReasonClean.NoMatchedExpression ||
    obj.reason === ReasonClean.StartupNoMatchedExpression;
  const isExpiredNotRestart = obj.reason === ReasonClean.ExpiredCookie;
  const isExpiredRestart = obj.reason === ReasonClean.ExpiredCookieRestart;
  const isCADCookieNoExpression =
    (obj.reason === ReasonClean.CADSiteDataCookie ||
      obj.reason === ReasonClean.CADSiteDataCookieRestart) &&
    obj.expression === undefined;
  const nonBlankCookieHostName = obj.cookie.hostname.trim() !== '';
  const cleanSiteDataInExpression = parseCleanSiteData(
    obj.expression?.cleanSiteData?.includes(siteData),
  );
  const isExpiredRestartCanClean =
    isExpiredRestart &&
    (obj.expression?.listType === ListType.GREY ||
      obj.expression === undefined);
  const isRestartCleanup =
    isExpiredRestartCanClean ||
    (obj.reason === ReasonClean.CADSiteDataCookieRestart &&
      obj.expression?.listType === ListType.GREY) ||
    obj.reason === ReasonClean.StartupCleanupAndGreyList;
  const canCleanSiteData =
    isCADCookieNoExpression || cleanSiteDataInExpression || isRestartCleanup;
  const cro: CleanReasonObject = {
    ...obj,
    cookie: {
      ...obj.cookie,
      value: debug ? '***' : obj.cookie.value,
    },
  };
  cadLog(
    {
      msg: 'CleanupService.filterSiteData: debug data.',
      x: {
        notProtectedByOpenTab,
        notInAnyLists,
        siteData,
        isExpiredNotRestart,
        isExpiredRestart,
        isCADCookieNoExpression,
        cleanSiteDataInExpression,
        isRestartCleanup,
        canCleanSiteData,
        nonBlankCookieHostName,
        notOpenTabAndCanClean: notProtectedByOpenTab && canCleanSiteData,
        CleanReasonObject: cro,
      },
    },
    debug,
  );
  const r =
    (notInAnyLists || (notProtectedByOpenTab && canCleanSiteData)) &&
    nonBlankCookieHostName;
  cadLog(
    {
      msg: `CleanupService.filterSiteData: ${siteData} cleanup returned ${r} for ${cro.cookie.hostname}`,
    },
    debug,
  );
  return r;
};

/**
 * Store all tabs' host domains to prevent cookie deletion from those domains
 * returns empty object if we ignore all open Tabs
 * Tabs now grouped by container e.g. 'default', 'firefox-container-1', '0'
 */
export const returnContainersOfOpenTabDomains = async (
  ignoreOpenTabs: boolean,
  cleanDiscardedTabs: boolean,
): Promise<Record<string, string[]>> => {
  if (ignoreOpenTabs) {
    return {};
  }
  const tabs = await browser.tabs.query({
    windowType: 'normal',
  });
  const openTabs: { [k: string]: Set<string> } = {};
  for (const tab of tabs) {
    if (isAWebpage(tab.url) && (!cleanDiscardedTabs || !tab.discarded)) {
      // Chrome doesn't have tab.cookieStoreId, so rely on tab.incognito
      const cookieStoreId = tab.cookieStoreId || (tab.incognito ? '1' : '0');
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
    greyCleanup: false,
    ignoreOpenTabs: false,
  },
) => {
  const debug = getSetting(state, SettingID.DEBUG_MODE) as boolean;
  const firefox = isFirefox(state.cache);
  const deletedSiteDataArrays: ActivityLog['browsingDataCleanup'] = {};
  const setOfDeletedDomainCookies = new Set<string>();
  const cachedResults: Required<ActivityLog> = {
    id: 'test',
    dateTime: new Date().toString(),
    recentlyCleaned: 0,
    storeIds: {},
    browsingDataCleanup: {},
    siteDataCleaned: false,
  };
  // Scrub private cookieStores
  const storesIdsToScrub = ['firefox-private', 'private', '1'];
  const openTabDomains = await returnContainersOfOpenTabDomains(
    cleanupProperties.ignoreOpenTabs,
    getSetting(state, SettingID.CLEAN_DISCARDED) as boolean,
  );
  const newCleanupProperties: CleanupPropertiesInternal = {
    ...cleanupProperties,
    openTabDomains,
  };

  const cookieStoreIds = new Set<string>();

  // Manually add default containers.
  switch (state.cache.browserDetect || browserDetect()) {
    case BrowserName.Firefox:
      cookieStoreIds.add('default');
      cookieStoreIds.add('firefox-default');
      if (await browser.extension.isAllowedIncognitoAccess()) {
        cookieStoreIds.add('firefox-private');
        cookieStoreIds.add('private');
      }
      break;
    case BrowserName.Chrome:
    case BrowserName.Opera:
      cookieStoreIds.add('0');
      if (await browser.extension.isAllowedIncognitoAccess()) {
        cookieStoreIds.add('1');
      }
      break;
    default:
      break;
  }

  // Store cookieStoreIds from the contextualIdentities API
  if (getSetting(state, SettingID.CONTEXTUAL_IDENTITIES)) {
    const contextualIdentitiesObjects =
      await browser.contextualIdentities.query({});

    for (const cio of contextualIdentitiesObjects) {
      cookieStoreIds.add(cio.cookieStoreId);
    }
  }

  // Store cookieStoreIds from the cookies API
  const cookieStores = (await browser.cookies.getAllCookieStores()) || [];
  for (const store of cookieStores) {
    if (
      getSetting(state, SettingID.CONTEXTUAL_IDENTITIES) ||
      !store.id.startsWith('firefox-container')
    ) {
      cookieStoreIds.add(store.id);
    }
  }

  // Clean for each cookieStore jar
  for (const id of cookieStoreIds) {
    let cookies: browser.Cookies.Cookie[] = [];
    try {
      cookies = await browser.cookies.getAll(
        returnOptionalCookieAPIAttributes(firefox, {
          storeId: id,
          partitionKey: {},
        } satisfies browser.Cookies.GetAllDetailsType),
      );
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

    // Extract away the CAD Internal Cookie from Clean Entries.
    const removedCookies = markedForDeletion.filter((c) => {
      return c.cookie.name !== CADCOOKIENAME;
    });

    if (removedCookies.length !== 0) {
      cachedResults.storeIds[id] = removedCookies;
    }
    cachedResults.recentlyCleaned += removedCookies.length;
    removedCookies.forEach((obj) => {
      setOfDeletedDomainCookies.add(
        getSetting(state, SettingID.CONTEXTUAL_IDENTITIES)
          ? `${obj.cookie.hostname} (${state.cache[obj.cookie.storeId]})`
          : obj.cookie.hostname,
      );
    });

    // Handle all other browsingData cleanups.
    const storeResults = await otherBrowsingDataCleanup(
      state,
      isSafeToCleanObjects,
      { storeId: id, openTabDomains },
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
