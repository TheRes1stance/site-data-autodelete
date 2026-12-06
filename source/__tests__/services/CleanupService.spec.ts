/**
 * Copyright (c) 2022 CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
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
import type * as browser from 'webextension-polyfill';
import { when } from 'jest-when';
import type {
  CleanReasonObject,
  CleanupPropertiesInternal,
  CookiePropertiesCleanup,
} from '../../src/typings/Cleanup';
import {
  ListType,
  ReasonClean,
  ReasonKeep,
  SettingID,
  SiteDataType,
} from '../../src/typings/Enums';
import type { Expression } from '../../src/typings/Global';
import {
  cleanCookies,
  cleanCookiesOperation,
  cleanSiteDataExceptWhitelist,
  clearCookiesForThisDomain,
  clearLocalStorageForThisDomain,
  clearSiteDataForThisDomain,
  filterSiteData,
  isSafeToClean,
  otherBrowsingDataCleanup,
  prepareCookie,
  removeSiteData,
  returnOpenTabDomains,
} from '../../src/services/CleanupService';
import { initialState } from '../__mock__/initialState';
import * as Lib from '../../src/services/Libs';
import { CADCOOKIENAME } from '../../src/services/Libs';
import { configureWrapStore, State } from '../../src/redux/Store';

const spyLib = global.generateSpies(Lib);

const ALL_TYPES = {
  cache: true,
  cacheStorage: true,
  fileSystems: true,
  indexedDB: true,
  localStorage: true,
  serviceWorkers: true,
};

const exp = (expression: string): Expression => ({
  expression,
  id: expression,
  listType: ListType.WHITE,
  storeId: 'default',
});

const stateWith = (
  whitelist: string[],
  settings: Partial<Record<SettingID, boolean | number>> = {},
): State => ({
  ...initialState,
  lists: whitelist.length ? { default: whitelist.map(exp) } : {},
  settings: {
    ...initialState.settings,
    ...Object.fromEntries(
      Object.entries(settings).map(([name, value]) => [
        name,
        { name, value: value as boolean | number },
      ]),
    ),
  },
});

const sampleTab: browser.Tabs.Tab = {
  active: true,
  hidden: false,
  highlighted: false,
  incognito: false,
  index: 0,
  isArticle: false,
  isInReaderMode: false,
  lastAccessed: 12345678,
  pinned: false,
  url: 'https://example.com',
  windowId: 1,
  id: 1,
};

const rawCookie = (
  domain: string,
  extra: Partial<browser.Cookies.Cookie> = {},
): browser.Cookies.Cookie => ({
  domain,
  firstPartyDomain: '',
  hostOnly: true,
  httpOnly: true,
  name: 'key',
  path: '/',
  sameSite: 'no_restriction',
  secure: true,
  session: true,
  storeId: '0',
  value: 'value',
  ...extra,
});

const cookie = (
  domain: string,
  extra: Partial<browser.Cookies.Cookie> = {},
): CookiePropertiesCleanup => prepareCookie(rawCookie(domain, extra));

const props = (
  openTabDomains: Record<string, string[]> = {},
  ignoreOpenTabs = false,
): CleanupPropertiesInternal => ({ ignoreOpenTabs, openTabDomains });

const removeCalls = () =>
  global.browser.browsingData.remove.mock.calls as unknown as [
    { origins?: string[]; excludeOrigins?: string[] },
    Record<string, boolean>,
  ][];

beforeEach(() => {
  when(global.browser.runtime.getManifest).calledWith().mockReturnValue({
    version: '0.12.34',
    name: 'test',
    manifest_version: 3,
  });
  when(global.browser.notifications.create)
    .calledWith(expect.any(String), expect.any(Object))
    .mockResolvedValue('testID' as never);
  when(global.browser.notifications.clear)
    .calledWith(expect.any(String))
    .mockResolvedValue(true as never);
  global.browser.i18n.getMessage.mockImplementation(
    (key: string) => key as never,
  );
  global.browser.browsingData.remove.mockResolvedValue(undefined as never);
  global.browser.cookies.remove.mockResolvedValue({} as never);
  global.browser.tabs.query.mockResolvedValue([] as never);
  (global.browser.storage.local.get as jest.Mock).mockResolvedValue({});
});

describe('prepareCookie()', () => {
  it('derives hostname and main domain', () => {
    const c = prepareCookie(rawCookie('.mail.example.com'));
    expect(c.preparedCookieDomain).toBe('https://mail.example.com/');
    expect(c.hostname).toBe('mail.example.com');
    expect(c.mainDomain).toBe('example.com');
  });

  it('uses the path of a local file cookie', () => {
    const c = prepareCookie(rawCookie('', { path: '/folder/file.html' }));
    expect(c.preparedCookieDomain).toBe('file:///folder/file.html');
    expect(c.hostname).toBe('file:///folder/file.html');
    expect(c.mainDomain).toBe('file:///folder/file.html');
  });

  it('derives partitionDomain from partitionKey.topLevelSite', () => {
    expect(
      prepareCookie(
        rawCookie('a.com', {
          partitionKey: { topLevelSite: 'https://example.com' },
        }),
      ).partitionDomain,
    ).toBe('example.com');
    expect(prepareCookie(rawCookie('a.com')).partitionDomain).toBeUndefined();
  });
});

describe('isSafeToClean()', () => {
  const state = stateWith(['*.kept.com', 'file:///Users/me/app']);

  it('keeps the cookies of sites in open tabs', () => {
    const r = isSafeToClean(state, cookie('a.com'), props({ '0': ['a.com'] }));
    expect(r).toMatchObject({
      cleanCookie: false,
      reason: ReasonKeep.OpenTabs,
    });
  });

  it('keeps a partitioned cookie while its top-level site is open', () => {
    const c = cookie('tracker.com', {
      partitionKey: { topLevelSite: 'https://a.com' },
    });
    expect(isSafeToClean(state, c, props({ '0': ['a.com'] })).cleanCookie).toBe(
      false,
    );
  });

  it('does not use the open tabs of the other cookie store', () => {
    const r = isSafeToClean(state, cookie('a.com'), props({ '1': ['a.com'] }));
    expect(r.cleanCookie).toBe(true);
  });

  it.each(['kept.com', 'www.kept.com', 'mail.kept.com'])(
    'keeps whitelisted %s',
    (domain) => {
      const r = isSafeToClean(state, cookie(domain), props());
      expect(r).toMatchObject({
        cleanCookie: false,
        reason: ReasonKeep.MatchedExpression,
        expression: expect.objectContaining({ expression: '*.kept.com' }),
      });
    },
  );

  it('keeps cookies of a whitelisted local folder', () => {
    const r = isSafeToClean(
      state,
      cookie('', { path: '/Users/me/app/index.html' }),
      props(),
    );
    expect(r.cleanCookie).toBe(false);
  });

  it('cleans cookies of other sites', () => {
    const r = isSafeToClean(state, cookie('notkept.com'), props());
    expect(r).toMatchObject({
      cleanCookie: true,
      reason: ReasonClean.NoMatchedExpression,
      expression: undefined,
    });
  });

  it('recognizes the marker cookie of older versions', () => {
    const r = isSafeToClean(
      state,
      cookie('other.com', { name: Lib.LEGACY_CADCOOKIENAME }),
      props(),
    );
    expect(r.reason).toBe(ReasonClean.CADSiteDataCookie);
  });

  it('cleans the marker cookie of other sites', () => {
    const r = isSafeToClean(
      state,
      cookie('other.com', { name: CADCOOKIENAME }),
      props(),
    );
    expect(r).toMatchObject({
      cleanCookie: true,
      reason: ReasonClean.CADSiteDataCookie,
    });
  });

  it('cleans a whitelisted site cookie set under another top-level site', () => {
    const c = cookie('kept.com', {
      partitionKey: { topLevelSite: 'https://other.com' },
    });
    const r = isSafeToClean(state, c, props());
    expect(r.cleanCookie).toBe(true);
    // The whitelisted site's own data must not be removed for it.
    expect(r.expression).toEqual(
      expect.objectContaining({ expression: '*.kept.com' }),
    );
  });

  it('keeps a whitelisted cookie under a whitelisted top-level site', () => {
    const c = cookie('kept.com', {
      partitionKey: { topLevelSite: 'https://sub.kept.com' },
    });
    expect(isSafeToClean(state, c, props()).cleanCookie).toBe(false);
  });

  it('cleans expired cookies of whitelisted sites only when enabled', () => {
    const expired = cookie('kept.com', { expirationDate: 1 });
    expect(isSafeToClean(state, expired, props()).cleanCookie).toBe(false);
    const r = isSafeToClean(
      stateWith(['*.kept.com'], { [SettingID.CLEAN_EXPIRED]: true }),
      expired,
      props(),
    );
    expect(r).toMatchObject({
      cleanCookie: true,
      reason: ReasonClean.ExpiredCookie,
    });
  });
});

describe('filterSiteData()', () => {
  const state = stateWith(['*.kept.com']);
  const check = (c: CookiePropertiesCleanup, open = {}) =>
    filterSiteData(isSafeToClean(state, c, props(open)));

  it('is true for sites that are not whitelisted', () => {
    expect(check(cookie('other.com'))).toBe(true);
    expect(check(cookie('other.com', { name: CADCOOKIENAME }))).toBe(true);
  });

  it('is false for whitelisted sites, also when one of their cookies goes', () => {
    expect(check(cookie('kept.com'))).toBe(false);
    expect(
      check(
        cookie('kept.com', {
          partitionKey: { topLevelSite: 'https://other.com' },
        }),
      ),
    ).toBe(false);
  });

  it('is false for open tabs', () => {
    expect(check(cookie('other.com'), { '0': ['other.com'] })).toBe(false);
  });

  it('is false without a hostname', () => {
    const obj = isSafeToClean(state, cookie('other.com'), props());
    expect(
      filterSiteData({ ...obj, cookie: { ...obj.cookie, hostname: ' ' } }),
    ).toBe(false);
  });
});

describe('cleanCookies()', () => {
  const toRemove = (c: CookiePropertiesCleanup) =>
    ({
      cached: false,
      cleanCookie: true,
      cookie: c,
      reason: ReasonClean.NoMatchedExpression,
    }) as CleanReasonObject;

  it('removes each cookie by store, name and URL', async () => {
    await cleanCookies(initialState, [
      toRemove(cookie('a.com')),
      toRemove(cookie('b.com', { storeId: '1', name: 'sid' })),
    ]);
    expect(global.browser.cookies.remove.mock.calls).toEqual([
      [{ name: 'key', storeId: '0', url: 'https://a.com/' }],
      [{ name: 'sid', storeId: '1', url: 'https://b.com/' }],
    ]);
  });

  it('passes the complete partitionKey of a partitioned cookie', async () => {
    const partitionKey = {
      topLevelSite: 'https://example.com',
      hasCrossSiteAncestor: true,
    };
    await cleanCookies(initialState, [
      toRemove(cookie('a.com', { partitionKey })),
    ]);
    expect(global.browser.cookies.remove).toHaveBeenCalledWith(
      expect.objectContaining({ partitionKey }),
    );
  });

  it('removes the rest and then throws when some removals fail', async () => {
    global.browser.cookies.remove
      .mockRejectedValueOnce(new Error('one') as never)
      .mockRejectedValueOnce(new Error('two') as never);
    await expect(
      cleanCookies(initialState, [
        toRemove(cookie('a.com')),
        toRemove(cookie('b.com')),
        toRemove(cookie('c.com')),
      ]),
    ).rejects.toThrow(AggregateError);
    expect(global.browser.cookies.remove).toHaveBeenCalledTimes(3);
  });
});

describe('removeSiteData()', () => {
  it('removes every given type for the origins at once', async () => {
    expect(
      await removeSiteData(
        initialState,
        Lib.SITEDATATYPES,
        ['https://a.com'],
        false,
      ),
    ).toBe(true);
    expect(removeCalls()).toEqual([
      [{ origins: ['https://a.com'] }, ALL_TYPES],
    ]);
  });

  it('reports an error and returns false', async () => {
    global.browser.browsingData.remove.mockRejectedValueOnce(
      new Error('nope') as never,
    );
    expect(
      await removeSiteData(
        initialState,
        [SiteDataType.CACHE],
        ['https://a.com'],
        false,
      ),
    ).toBe(false);
    expect(spyLib.throwErrorNotification).toHaveBeenCalledTimes(1);
  });
});

describe('otherBrowsingDataCleanup()', () => {
  const state = stateWith(['*.kept.com']);
  const objs = (...cs: CookiePropertiesCleanup[]) =>
    cs.map((c) => isSafeToClean(state, c, props({ '0': ['open.com'] })));

  it('removes all site data of cleaned, non-whitelisted sites', async () => {
    const result = await otherBrowsingDataCleanup(
      state,
      objs(
        cookie('a.com'),
        cookie('.a.com', { name: 'b' }),
        cookie('kept.com'),
        cookie('open.com'),
        cookie('', { path: '/tmp/x.html' }),
      ),
      '0',
    );
    expect(removeCalls()).toHaveLength(1);
    const [options, types] = removeCalls()[0];
    expect(types).toEqual(ALL_TYPES);
    expect(options.origins).toEqual(
      expect.arrayContaining(['https://a.com', 'https://www.a.com']),
    );
    expect(options.origins?.join()).not.toMatch(/kept|open|file/);
    for (const sd of Lib.SITEDATATYPES) {
      expect(result?.[sd]).toEqual(['a.com', '.a.com']);
    }
  });

  it('does nothing for incognito cookies', async () => {
    expect(
      await otherBrowsingDataCleanup(state, objs(cookie('a.com')), '1'),
    ).toEqual({});
    expect(global.browser.browsingData.remove).not.toHaveBeenCalled();
  });

  it('does nothing when no site qualifies', async () => {
    await otherBrowsingDataCleanup(state, objs(cookie('kept.com')), '0');
    expect(global.browser.browsingData.remove).not.toHaveBeenCalled();
  });

  it('reports nothing cleaned when the removal fails', async () => {
    global.browser.browsingData.remove.mockRejectedValueOnce(
      new Error('nope') as never,
    );
    expect(
      await otherBrowsingDataCleanup(state, objs(cookie('a.com')), '0'),
    ).toEqual({});
  });
});

describe('returnOpenTabDomains()', () => {
  it('returns nothing when open tabs are ignored', async () => {
    expect(await returnOpenTabDomains(true)).toEqual({});
    expect(global.browser.tabs.query).not.toHaveBeenCalled();
  });

  it('groups main domains of web pages by regular and incognito store', async () => {
    global.browser.tabs.query.mockResolvedValue([
      { url: 'https://mail.google.com/x' },
      { url: 'https://www.google.com' },
      { url: 'https://private.test', incognito: true },
      { url: 'chrome://settings' },
      { url: 'file:///tmp/a.html' },
    ] as never);
    expect(await returnOpenTabDomains(false)).toEqual({
      '0': ['google.com', 'file:///tmp'],
      '1': ['private.test'],
    });
  });
});

describe('cleanCookiesOperation()', () => {
  const state = stateWith(['*.kept.com']);
  beforeEach(() => {
    global.browser.extension.isAllowedIncognitoAccess.mockResolvedValue(
      true as never,
    );
    jest
      .mocked(global.browser.cookies.getAllCookieStores)
      .mockResolvedValue([{ id: '0', tabIds: [] }] as never);
    when(global.browser.cookies.getAll)
      .calledWith({ storeId: '0', partitionKey: {} })
      .mockResolvedValue([
        rawCookie('kept.com'),
        rawCookie('gone.com'),
        rawCookie('open.com'),
        rawCookie('marker.com', { name: CADCOOKIENAME }),
      ] as never);
    when(global.browser.cookies.getAll)
      .calledWith({ storeId: '1', partitionKey: {} })
      .mockResolvedValue([rawCookie('secret.com', { storeId: '1' })] as never);
    global.browser.tabs.query.mockResolvedValue([
      { url: 'https://open.com' },
    ] as never);
  });

  it('cleans everything except the whitelist and open tabs', async () => {
    const { cachedResults, setOfDeletedDomainCookies } =
      await cleanCookiesOperation(state, { ignoreOpenTabs: false });
    const removed = global.browser.cookies.remove.mock.calls.map(
      ([d]) => d.url,
    );
    expect(removed.sort()).toEqual([
      'https://gone.com/',
      'https://marker.com/',
      'https://secret.com/',
    ]);
    // The marker is internal and incognito is not logged.
    expect(setOfDeletedDomainCookies).toEqual(['gone.com']);
    expect(cachedResults.recentlyCleaned).toBe(2);
    expect(Object.keys(cachedResults.storeIds)).toEqual(['0']);
    expect(cachedResults.siteDataCleaned).toBe(true);
    expect(cachedResults.browsingDataCleanup[SiteDataType.CACHE]).toEqual([
      'gone.com',
      'marker.com',
    ]);
    // Site data is removed once, for the regular profile only.
    expect(removeCalls()).toHaveLength(1);
  });

  it('cleans open tabs too when asked', async () => {
    await cleanCookiesOperation(state, { ignoreOpenTabs: true });
    expect(
      global.browser.cookies.remove.mock.calls.map(([d]) => d.url),
    ).toEqual(expect.arrayContaining(['https://open.com/']));
  });

  it('skips the incognito store without incognito access', async () => {
    global.browser.extension.isAllowedIncognitoAccess.mockResolvedValue(
      false as never,
    );
    await cleanCookiesOperation(state, { ignoreOpenTabs: false });
    expect(global.browser.cookies.getAll).not.toHaveBeenCalledWith({
      storeId: '1',
      partitionKey: {},
    });
  });

  it('keeps going when a cookie store cannot be read', async () => {
    when(global.browser.cookies.getAll)
      .calledWith({ storeId: '1', partitionKey: {} })
      .mockRejectedValue(new Error('no store') as never);
    const { setOfDeletedDomainCookies } = await cleanCookiesOperation(state);
    expect(setOfDeletedDomainCookies).toEqual(['gone.com']);
  });
});

describe('manual cleanup of one site', () => {
  const store = () => configureWrapStore(initialState);

  it('clearSiteDataForThisDomain removes all site data of the site', async () => {
    expect(
      await store()
        .dispatch(clearSiteDataForThisDomain({ hostname: 'a.com' }))
        .unwrap(),
    ).toBe(true);
    const [options, types] = removeCalls()[0];
    expect(types).toEqual(ALL_TYPES);
    expect(options.origins).toContain('https://www.a.com');
  });

  it('clearSiteDataForThisDomain ignores a blank hostname', async () => {
    expect(
      await store()
        .dispatch(clearSiteDataForThisDomain({ hostname: ' ' }))
        .unwrap(),
    ).toBe(false);
    expect(global.browser.browsingData.remove).not.toHaveBeenCalled();
  });

  it('clearCookiesForThisDomain removes the cookies except the marker', async () => {
    when(global.browser.cookies.getAll)
      .calledWith({ domain: 'a.com', partitionKey: {} })
      .mockResolvedValue([
        rawCookie('a.com'),
        rawCookie('a.com', { name: 'b' }),
        rawCookie('a.com', { name: CADCOOKIENAME }),
      ] as never);
    expect(
      await store()
        .dispatch(
          clearCookiesForThisDomain({ ...sampleTab, url: 'https://a.com' }),
        )
        .unwrap(),
    ).toBe(true);
    expect(global.browser.cookies.remove).toHaveBeenCalledTimes(2);
    expect(global.browser.notifications.create).toHaveBeenCalledTimes(1);
  });

  it('clearCookiesForThisDomain reports when there is nothing to clean', async () => {
    when(global.browser.cookies.getAll)
      .calledWith({ domain: 'a.com', partitionKey: {} })
      .mockResolvedValue([] as never);
    expect(
      await store()
        .dispatch(
          clearCookiesForThisDomain({ ...sampleTab, url: 'https://a.com' }),
        )
        .unwrap(),
    ).toBe(false);
    expect(global.browser.i18n.getMessage).toHaveBeenCalledWith(
      'manualCleanNothing',
      expect.any(Array),
    );
  });

  it('clearLocalStorageForThisDomain clears it in the page', async () => {
    when(global.browser.scripting.executeScript)
      .calledWith(expect.any(Object))
      .mockResolvedValue([{ result: { local: 2, session: 0 } }] as never);
    expect(
      await store()
        .dispatch(clearLocalStorageForThisDomain(sampleTab))
        .unwrap(),
    ).toBe(true);
    expect(global.browser.scripting.executeScript).toHaveBeenCalledWith(
      expect.objectContaining({ target: { tabId: 1, allFrames: true } }),
    );
  });

  it('clearLocalStorageForThisDomain reports errors', async () => {
    when(global.browser.scripting.executeScript)
      .calledWith(expect.any(Object))
      .mockRejectedValue(new Error('test') as never);
    expect(
      await store()
        .dispatch(clearLocalStorageForThisDomain(sampleTab))
        .unwrap(),
    ).toBe(false);
    expect(spyLib.throwErrorNotification).toHaveBeenCalledTimes(1);
  });
});

describe('cleanSiteDataExceptWhitelist()', () => {
  it('removes all site data except whitelisted sites, their www hosts and local files', async () => {
    const result = await cleanSiteDataExceptWhitelist(
      stateWith([
        '*.a.com',
        '*.b.org',
        'www.c.net',
        'file:///Users/me/app',
        '/regex/',
      ]),
      false,
    );
    expect(removeCalls()).toHaveLength(1);
    const [options, types] = removeCalls()[0];
    expect(types).toEqual(ALL_TYPES);
    expect(options.excludeOrigins?.sort()).toEqual(
      [
        'http://a.com',
        'https://a.com',
        'http://www.a.com',
        'https://www.a.com',
        'http://b.org',
        'https://b.org',
        'http://www.b.org',
        'https://www.b.org',
        'http://www.c.net',
        'https://www.c.net',
        'file://',
      ].sort(),
    );
    for (const sd of Lib.SITEDATATYPES) {
      expect(result?.[sd]).toEqual(['allSitesExceptWhitelistText']);
    }
  });

  it('keeps visited whitelisted subdomains and open tabs', async () => {
    (global.browser.storage.local.get as jest.Mock).mockResolvedValue({
      keptHosts: { 'mail.b.org': 1, 'x.other.com': 1 },
    });
    global.browser.tabs.query.mockResolvedValue([
      { url: 'https://open.site/page' },
      { url: 'file:///tmp/a.html' },
      { url: 'https://secret.site/', incognito: true },
    ] as never);
    await cleanSiteDataExceptWhitelist(stateWith(['*.b.org']), false);
    const origins = removeCalls()[0][0].excludeOrigins;
    expect(origins).toEqual(
      expect.arrayContaining([
        'https://mail.b.org',
        'https://www.mail.b.org',
        'https://open.site',
        'https://www.open.site',
        'file://',
      ]),
    );
    expect(origins).not.toContain('https://x.other.com');
    expect(origins).not.toContain('https://secret.site');
  });

  it('removes everything when nothing is kept', async () => {
    global.browser.tabs.query.mockResolvedValue([
      { url: 'https://open.site/page' },
    ] as never);
    await cleanSiteDataExceptWhitelist(stateWith([]), true);
    expect(removeCalls()[0][0]).toEqual({});
  });

  it('reports nothing when the removal fails', async () => {
    global.browser.browsingData.remove.mockRejectedValueOnce(
      new Error('nope') as never,
    );
    expect(await cleanSiteDataExceptWhitelist(stateWith([]), true)).toEqual({});
  });
});
