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

import ipaddr from 'ipaddr.js';
import shortid from 'shortid';
import browser from 'webextension-polyfill';
import type {
  CADLogItem,
  Expression,
  StoreIdToExpressionList,
} from '../typings/Global';
import { SettingID, SiteDataType } from '../typings/Enums';
import type { State } from '../redux/Store';

/* --- CONSTANTS --- */
export const CADCOOKIENAME = 'SiteDataAutoDeleteMarker';
/** Marker cookie name of Cookie AutoDelete; still recognized so old markers stay hidden. */
export const LEGACY_CADCOOKIENAME = 'CookieAutoDeleteBrowsingDataCleanup';

/** True for the extension's own cleanup marker cookie (any version). */
export const isMarkerCookie = (name: string): boolean =>
  name === CADCOOKIENAME || name === LEGACY_CADCOOKIENAME;

/** Product name for notification titles and file names. */
const productName = (): string => browser.runtime.getManifest().name;
/** The one list that holds the whitelist (lists are keyed by it). */
export const WHITELIST_ID = 'default';

/**
 * Every site data type that chrome.browsingData can remove per origin. All of
 * them are always cleaned. Chrome also removes third-party (partitioned)
 * storage embedded under the given origins.
 */
export const SITEDATATYPES = [
  SiteDataType.CACHE,
  SiteDataType.CACHESTORAGE,
  SiteDataType.FILESYSTEMS,
  SiteDataType.INDEXEDDB,
  SiteDataType.LOCALSTORAGE,
  SiteDataType.SERVICEWORKERS,
];

/* --- FUNCTIONS --- */
/**
 * Console Log Outputs - Mostly For Debugging
 */
export const cadLog = (x: CADLogItem, output: boolean): void => {
  if (!x.msg || x.msg.trim() === '') return;
  if (!output) return;
  const h = `${productName()} ${browser.runtime.getManifest().version}`;
  const cOut = [
    // eslint-disable-next-line no-console
    console.debug,
    // eslint-disable-next-line no-console
    console.error,
    // eslint-disable-next-line no-console
    console.info,
    // eslint-disable-next-line no-console
    console.log,
    // eslint-disable-next-line no-console
    console.warn,
  ];
  const cTypes = ['debug', 'error', 'info', 'log', 'warn'];
  let type = (x.type || 'debug').toLowerCase();
  if (!cTypes.includes(type)) {
    // eslint-disable-next-line no-console
    console.error(
      `${h} - Invalid Console Output Type given [ ${type} ].  Using [debug] instead.`,
    );
    type = 'debug';
  }
  // Try to determine what type of object it is.
  const tx = typeof x.x;
  let data = '';
  switch (tx) {
    case 'boolean':
    case 'number':
    case 'string':
      data = x.x.toString();
      break;
    case 'undefined':
      break;
    case 'object':
      data = JSON.stringify(x.x, null, 2);
      break;
    default:
      // eslint-disable-next-line no-console
      console.warn(
        `${h} - Received unexpected typeof [ ${tx} ].  Attempting to display it...`,
      );
      data = x.x.toString();
      break;
  }
  // Output to console.
  cOut[cTypes.indexOf(type)](`${h} - ${type} - ${x.msg}\n${data}`);
};

/**
 * Create Partial Cookie info for debug
 */
export const createPartialTabInfo = (
  tab: Partial<browser.Tabs.Tab>,
): Partial<browser.Tabs.Tab> => {
  return {
    discarded: tab.discarded,
    id: tab.id,
    incognito: tab.incognito,
    status: tab.status,
    url: tab.url,
    windowId: tab.windowId,
  };
};

/**
 * Extract the main domain from sub domains
 *   - sub.sub.domain.com ==> domain.com
 * Local html directory/files will return itself
 */
export const extractMainDomain = (domain: string): string => {
  if (domain === '') return '';
  // return itself if it is a local html file or IP Address.
  if (domain.startsWith('file://') || ipaddr.isValid(domain)) return domain;

  // https://en.wikipedia.org/wiki/Second-level_domain
  const secondLvlDomains = [
    'biz',
    'com',
    'edu',
    'gov',
    'ltd',
    'mod',
    'net',
    'org',
    'police',
    'school',
  ];

  // Delete a '.' if domain contains it at the end
  const eDot = domain.endsWith('.');
  const editedDomain = trimDot(domain);
  const partsOfDomain = editedDomain.split('.');
  const length = partsOfDomain.length;
  const secondLevel = partsOfDomain[length - 2];

  // Check for country top level domain
  if (
    length > 2 &&
    (secondLevel.length === 2 ||
      (secondLvlDomains.includes(secondLevel) &&
        partsOfDomain[length - 1].length === 2))
  ) {
    return `${partsOfDomain.slice(length - 3).join('.')}${eDot ? '.' : ''}`;
  }
  return `${partsOfDomain.slice(length - 2).join('.')}${eDot ? '.' : ''}`;
};

/**
 * This fetches all (first party) cookies for a given tab domain
 * @param state The webextension state
 * @param tab The tab to fetch all (first party) cookies for.
 */
export const getAllCookiesForDomain = async (
  state: State,
  tab: browser.Tabs.Tab,
): Promise<browser.Cookies.Cookie[] | undefined> => {
  if (!tab.url || tab.url === '') return;
  if (tab.url.startsWith('about:') || tab.url.startsWith('chrome:')) return;
  const debug = getSetting(state, SettingID.DEBUG_MODE) as boolean;
  const partialTabInfo = createPartialTabInfo(tab);
  const { cookieStoreId, url } = tab;
  const hostname = getHostname(url);
  if (hostname === '') {
    cadLog(
      {
        msg: 'Libs.getAllCookiesForDomain:  hostname parsed empty for tab url.',
        x: { partialTabInfo, hostname },
      },
      debug,
    );
    return;
  }
  const cookies: browser.Cookies.Cookie[] = [];

  if (hostname.startsWith('file:')) {
    const allCookies = await browser.cookies.getAll({
      storeId: cookieStoreId,
      partitionKey: {},
    });
    const regExp = new RegExp(hostname.slice(7)); // take out 'file://'
    cadLog(
      {
        msg: 'Libs.getAllCookiesForDomain:  Local File Regex to rest on cookie.path',
        x: { partialTabInfo, hostname, regExp: regExp.toString() },
      },
      debug,
    );
    allCookies
      .filter((c) => c.domain === '' && regExp.test(c.path))
      .forEach((cc) => cookies.push(cc));
  } else {
    cadLog(
      {
        msg: 'Libs.getAllCookiesForDomain:  browser.cookies.getAll for domain.',
        x: {
          partialTabInfo,
          domain: hostname,
        },
      },
      debug,
    );
    const cookiesDomain = await browser.cookies.getAll({
      domain: hostname,
      storeId: cookieStoreId,
      partitionKey: {},
    });
    cookiesDomain.forEach((c) => cookies.push(c));
  }

  cadLog(
    {
      msg: 'Libs.getAllCookiesForDomain:  Filtered Cookie Count',
      x: {
        partialTabInfo,
        tabURL: tab.url,
        hostname,
        cookieCount: cookies.length,
      },
    },
    debug,
  );

  return cookies;
};

/**
 * Returns the host name of the url.
 *   - https://en.wikipedia.org/wiki/Cat ==> en.wikipedia.org
 *
 * Local file will return the directory of that file.
 *   - file:///home/user/documents/file.html ==> file:///home/user/documents
 *   - file:///D:/user/documents/file.html ==> file:///D:/user/documents
 */
export const getHostname = (urlToGetHostName: string | undefined): string => {
  if (!urlToGetHostName) {
    return '';
  }
  if (urlToGetHostName.startsWith('file:')) {
    // This assumes the browser supplied us with a valid local file url.
    // E.g. file:///C:/test.html or file:///home/user/test.html
    return urlToGetHostName.slice(0, urlToGetHostName.lastIndexOf('/'));
  }
  try {
    // Strip "www." if the URL starts with it.
    const hostname = new URL(urlToGetHostName).hostname.replace(
      /^www[a-z0-9]?\./,
      '',
    );
    // Remove enclosing [ ] from IPv6 for ipaddr parsing
    if (hostname.startsWith('[') && hostname.endsWith(']')) {
      return hostname.slice(1, -1);
    }
    return hostname;
  } catch (err) {
    return '';
  }
};

/**
 * Returns all matched Expressions from a single list.
 * Can pass in either a single list of Expression or the entire State
 * First checks for IP, then CIDR, then falls back to Regular Expression.
 * If no input given, return all expressions from that list.
 * @param lists The Container List of Expressions from State.lists
 * @param search whether we're searching for a regex or matching
 * @param input The string for testing
 * @param storeId The storeId/Container
 */
export const getMatchedExpressions = (
  lists: StoreIdToExpressionList,
  storeId: string,
  input?: string,
  search = false,
): ReadonlyArray<Expression> => {
  const expressions = lists[storeId] || [];
  if (expressions.length === 0 || !input || input.trim().length == 0)
    return expressions;
  // Check if input is a valid IP Address (IPv4 or IPv6) (non-CIDR)
  // This takes care of IPv4-mapped IPv6 address (converts to IPv4 counterpart)
  let iip = ipaddr.isValid(input) ? ipaddr.process(input) : undefined;
  // If initial test passes, do further checks.
  // This makes sure the IP Address is a full four part decimal.
  if (
    iip &&
    iip.kind() == 'ipv4' &&
    !ipaddr.IPv4.isValidFourPartDecimal(input)
  ) {
    iip = undefined;
  }
  return expressions.filter((expression) => {
    const exp = expression.expression;
    const isRegExp = exp.startsWith('/') && exp.endsWith('/');
    if (
      !search &&
      !isRegExp &&
      (exp.startsWith('file:') || input.startsWith('file:'))
    ) {
      return matchFileExpression(exp, input);
    }
    if (iip) {
      const ipResult = matchIPInExpression(exp, iip);
      if (ipResult !== undefined) return ipResult;
    } // Input not an IP.  Fallback to Regexp
    return search
      ? getSearchResults(exp, input)
      : new RegExp(globExpressionToRegExp(exp)).test(input);
  });
};

/**
 * Attempts to match an expression string in a variety of ways.
 * @param exp  string - The expression/domain string
 * @param input  string - The string to search for
 */
export const getSearchResults = (
  exp: Expression['expression'],
  input: string,
): boolean => {
  try {
    const ixp1 = globExpressionToRegExp(input).slice(0, -1).toLowerCase();
    const exp1 = exp.toLowerCase();
    const exp2 = exp1.slice(exp1.startsWith('*.') ? 2 : 0);
    return (
      new RegExp(globExpressionToRegExp(exp), 'i').test(input) ||
      new RegExp(globExpressionToRegExp(input), 'i').test(exp) ||
      new RegExp(ixp1, 'i').test(exp) ||
      exp1.startsWith(ixp1) ||
      exp1.startsWith(input) ||
      exp2.startsWith(input) ||
      exp2.startsWith(ixp1) ||
      exp1.endsWith(ixp1) ||
      exp1.endsWith(input) ||
      exp1.includes(ixp1)
    );
  } catch (e) {
    return false;
  }
};

/**
 * Gets the value of the setting
 */
export const getSetting = (
  state: State,
  settingName: SettingID,
): string | number | boolean => state.settings[settingName].value;

/**
 * Converts a expression to its regular expression equivalent
 */
export const globExpressionToRegExp = (glob: string): string => {
  const normalizedGlob = glob.trim();
  if (normalizedGlob.slice(0, 1) === '/' && normalizedGlob.slice(-1) === '/') {
    // Treat /str/ as regular expression str
    return normalizedGlob.slice(1, -1);
  }
  const wildStart = normalizedGlob.startsWith('*.');

  return `${`${wildStart ? '(^|.)' : '^'}${normalizedGlob.slice(wildStart ? 2 : 0)}`
    .replace(/[[\]\\/.]/g, '\\$&')
    .replace(/\*/g, '.*')}$`;
};

/**
 * Returns true if it is an IP (v4 or v6)
 */
export const isAnIP = (url: string | undefined): boolean => {
  if (!url) {
    return false;
  }
  const hostname = getHostname(url);
  return (
    ipaddr.IPv4.isValidFourPartDecimal(hostname) ||
    ipaddr.IPv6.isValid(hostname)
  );
};

/**
 * Returns true if it is a webpage or a local file
 */
export const isAWebpage = (URL: string | undefined): boolean => {
  if (!URL) {
    return false;
  }
  return !!(URL.match(/^http:/) || URL.match(/^https:/) || URL.match(/^file:/));
};

/**
 * Chrome keeps the data of all local files under one origin (file://), so
 * they cannot be kept or cleaned by folder: the whitelist holds them as one
 * entry, LOCAL_FILES_ENTRY.
 */
export const LOCAL_FILES_ENTRY = 'file://';

/** A local file entry matches every local file, and nothing else. */
export const matchFileExpression = (exp: string, input: string): boolean =>
  exp.startsWith('file:') && input.startsWith('file:');

/**
 * Checks if given IP Address is in an Expression.
 * Attempts to match full IP Address, allows CIDR notation.
 * @param iip
 * @param exp
 */
export const matchIPInExpression = (
  exp: Expression['expression'],
  iip: ipaddr.IPv4 | ipaddr.IPv6,
): boolean | undefined => {
  // Check if expression is a single IP Address (IPv4 or IPv6), non CIDR
  if (ipaddr.isValid(exp)) {
    // This takes care of IPv4-mapped IPv6 address (converts to IPv4 counterpart)
    const eip = ipaddr.process(exp);
    // Returns false if trying to match IPv4 and IPv6 together.
    // Putting this through the match function below will throw error.
    if (iip.kind() !== eip.kind()) return false;
    // Both kinds match at this point.
    let bits = 0;
    switch (eip.kind()) {
      case 'ipv4':
        bits = 32;
        break;
      case 'ipv6':
        bits = 128;
        break;
    }
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore Needed otherwise TS complains about no compatibility in union signatures.
    return eip.match(iip, bits);
  } // Not a single IP Address in Expression.
  // Check for CIDR notation '10.0.0.0/8' or '::/48'
  const cidrNotation = exp.split('/');
  // [0] should be IP, [1] should be CIDR range number
  if (cidrNotation.length === 2) {
    if (ipaddr.isValid(cidrNotation[0])) {
      try {
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore Needed otherwise TS complains about no compatibility in union signatures.
        return iip.match(ipaddr.parseCIDR(exp));
      } catch (e) {
        // Most likely an attempt to match IPv4 and IPv6 together,
        // or CIDR is invalid.
        return false;
      }
    } // First part is not a valid IP.  Fallback to Regexp.
  } // Expression Slash Array length not 2.  Fallback to Regexp.
  return undefined;
};

/**
 * Origins to pass to chrome.browsingData for a domain: http and https, with
 * and without www.
 */
export const prepareCleanupDomains = (domain: string): string[] => {
  if (domain.trim() === '') return [];
  let d: string = domain.trim();
  const domains = new Set<string>();
  if (ipaddr.IPv4.isValidFourPartDecimal(d)) {
    domains.add(d);
  } else if (ipaddr.IPv6.isValid(d)) {
    domains.add(`[${d}]`);
  } else {
    const www = new RegExp(/^www[0-9a-z]?\./i);
    const sDot = new RegExp(/^\./);
    // Most likely not an IPv4 or IPv6 address. Presuming domain.
    if (sDot.test(d)) {
      // dot at beginning.  .sub.doma.in(.)
      d = d.slice(1);
    }
    // at this point it should be all unison - sub.doma.in(.)
    domains.add(d); // sub.doma.in
    domains.add(`.${d}`); // .sub.doma.in

    if (!www.test(d)) {
      domains.add(`www.${d}`); // www.sub.doma.in
      domains.add(`.www.${d}`); // .www.sub.doma.in
    }
  }

  const origins: string[] = [];
  for (const d of domains) {
    origins.push(`http://${d}`);
    origins.push(`https://${d}`);
  }
  return origins;
};

/**
 * Puts the domain in the right format for browser.cookies.remove()
 */
export const prepareCookieDomain = (cookie: browser.Cookies.Cookie): string => {
  let cookieDomain = cookie.domain.trim();
  if (cookieDomain.length === 0 && cookie.path.trim().length !== 0) {
    // No Domain - presuming local file (file:// protocol)
    return `file://${cookie.path}`;
  }

  if (ipaddr.IPv6.isValid(cookieDomain)) {
    cookieDomain = `[${cookieDomain}]`;
  }

  const sDot = cookieDomain.startsWith('.') ? 1 : 0;

  return `http${cookie.secure ? 's' : ''}://${cookieDomain.slice(sDot)}${cookie.path}`;
};

/**
 * Returns the first available matched expression.
 * wrapper for getMatchedExpressions
 */
export const returnMatchedExpressionObject = (
  state: State,
  hostname: string,
): Expression | undefined => {
  return getMatchedExpressions(state.lists, WHITELIST_ID, hostname)[0];
};

/**
 * Show a notification
 * @param x Contains object consisting of:
 *          - duration: number in seconds
 *          - msg: notification content
 *          - title: notification title
 * @param display Whether to display the notification.
 */
export const showNotification = (
  x: {
    duration: number;
    msg: string;
    title?: string;
  },
  display = true,
): void => {
  if (!display) return;
  const sid = `sdad-notification-${shortid.generate()}`;
  browser.notifications.create(sid, {
    iconUrl: browser.runtime.getURL('icons/icon_48.png'),
    message: x.msg,
    title: `${productName()} · ${
      x.title ? x.title : browser.i18n.getMessage('manualActionNotification')
    }`,
    type: 'basic',
  });
  void waitUntil(sleep(x.duration * 1000)).then(() =>
    browser.notifications.clear(sid),
  );
};

/**
 * Makes the proper site data property key for browser.browsingData.remove.
 * i.e. Cache => cache ; LocalStorage => localStorage
 * @param siteData The Site Data to convert to browser format.
 */
export const siteDataToBrowser = (siteData: SiteDataType): string =>
  `${siteData[0].toLowerCase()}${siteData.slice(1)}`;

/** True if sites get cleaned automatically on tab close or at browser start. */
export const isCleaningEnabled = (state: State): boolean =>
  state.settings[SettingID.ACTIVE_MODE]?.value === true ||
  state.settings[SettingID.STARTUP_CLEANUP]?.value === true;

/**
 * Sleep execution for ms.
 * Ensures no 0 second setTimeout otherwise side effects.
 * Ensures we don't go over max signed 32-bit Int of 2,147,483,647
 */
export const sleep = (ms: number): Promise<void> => {
  return new Promise((r) =>
    setTimeout(r, ms < 250 ? 250 : ms > 2147483500 ? 2147483500 : ms),
  );
};

/**
 * Waits until the promise resolves, while keeping the extension alive.
 */
export const waitUntil = async (promise: Promise<unknown>) => {
  browser.runtime.getPlatformInfo(); // Refresh SW lifecycle immediately.
  const keepAlive = setInterval(browser.runtime.getPlatformInfo, 25 * 1000);
  try {
    await promise;
  } finally {
    clearInterval(keepAlive);
  }
};

/**
 * Show an Error notification
 * @param e The Error (Error Object)
 * @param duration number in seconds
 */
export const throwErrorNotification = (e: Error, duration: number): void => {
  const nid = `sdad-notification-failed-${shortid.generate()}`;
  browser.notifications.create(nid, {
    iconUrl: browser.runtime.getURL('icons/icon_48_red.png'),
    message: e.message,
    title: `${productName()} · ${browser.i18n.getMessage('errorText')}`,
    type: 'basic',
  });
  void waitUntil(sleep(duration * 1000)).then(() =>
    browser.notifications.clear(nid),
  );
};

/**
 * Trim leading and ending dot of a string
 */
export const trimDot = (str: string): string => str.replace(/^[.]+|[.]+$/g, '');

/**
 * Validate a single Expression.
 * Returns undefined if valid.  Otherwise returns an error message.
 * @param input The Domain Expression to validate.
 */
export const validateExpressionDomain = (input: string): string => {
  const inputTrim = input.trim();
  if (!inputTrim) return browser.i18n.getMessage('inputErrorEmpty');
  if (inputTrim === LOCAL_FILES_ENTRY) return '';
  if (inputTrim.startsWith('/') && inputTrim.endsWith('/')) {
    // Regular Expression
    try {
      new RegExp(inputTrim.slice(1, -1));
    } catch (e) {
      return browser.i18n.getMessage('inputErrorRegExp', [`${e}`]);
    }
  } else {
    // not Regex
    if (inputTrim.startsWith('/')) {
      // missing end slash.
      return browser.i18n.getMessage('inputErrorSlashStartMissingEnd');
    }
    if (inputTrim.endsWith('/')) {
      // missing beginning slash, or not regex
      return browser.i18n.getMessage('inputErrorSlashEndMissingStart');
    }
    if (inputTrim.indexOf(',') !== -1) {
      // no commas allowed in non-regex
      return browser.i18n.getMessage('inputErrorComma');
    }
  }
  if (inputTrim.indexOf(' ') !== -1) {
    // no spaces allowed in hostnames or RegExp.
    return browser.i18n.getMessage('inputErrorSpace');
  }
  return '';
};

/**
 * Turns what the user typed into a whitelist entry. A site is always kept
 * together with its subdomains, so "google.com", "www.google.com" and
 * "https://google.com/maps" all become "*.google.com". Any local file or
 * folder (file://...) becomes LOCAL_FILES_ENTRY, which keeps all local files.
 * IP addresses, CIDR ranges, regular expressions (/.../) and other patterns
 * with * are kept as typed.
 */
export const normalizeWhitelistEntry = (input: string): string => {
  const e = input.trim();
  if (e === '') return e;
  if (e.toLowerCase().startsWith('file:')) return LOCAL_FILES_ENTRY;
  if (e.startsWith('/') && e.endsWith('/') && e.length > 1) return e;
  if (ipaddr.isValid(e) || ipaddr.isValid(e.split('/')[0])) return e;
  let host = e.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  host = host.split(/[/?#]/)[0];
  if (host.startsWith('[') && host.includes(']')) {
    return host.slice(1, host.indexOf(']'));
  }
  host = host.replace(/:\d+$/, '').replace(/\.+$/, '').toLowerCase();
  if (ipaddr.isValid(host)) return host;
  host = host.replace(/^\*\./, '').replace(/^www[0-9a-z]?\./, '');
  if (host === '' || host.includes('*')) return e;
  return `*.${host}`;
};

/**
 * The whitelist entry for a page: its main domain with all subdomains
 * ("*.example.com" for mail.example.com), LOCAL_FILES_ENTRY for a local
 * file, or an IP address. Empty if the URL has no site.
 */
export const whitelistEntryForUrl = (url: string | undefined): string => {
  if (!isAWebpage(url)) return '';
  const hostname = getHostname(url);
  if (hostname.startsWith('file:')) return LOCAL_FILES_ENTRY;
  if (hostname === '' || isAnIP(url)) return hostname;
  return normalizeWhitelistEntry(extractMainDomain(hostname));
};
