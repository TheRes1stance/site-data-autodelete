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

import { when } from 'jest-when';
import type { Store } from 'redux';
import type * as browser from 'webextension-polyfill';

import { configureWrapStore, State } from '../../src/redux/Store';
import * as Lib from '../../src/services/Libs';
import StoreUser from '../../src/services/StoreUser';
import CleanupMarker from '../../src/services/CleanupMarker';
import { addExpression, clearExpressions } from '../../src/redux/ListsSlice';
import { ListType } from '../../src/typings/Enums';
import { resetSettings } from '../../src/redux/SettingsSlice';

import { initialState } from '../__mock__/initialState';

const spyLib = global.generateSpies(Lib);

jest.useFakeTimers();

const store: Store<State> = configureWrapStore(initialState);
StoreUser.init(store);

const sampleTab: browser.Tabs.Tab = {
  active: true,
  discarded: false,
  hidden: false,
  highlighted: false,
  incognito: false,
  index: 0,
  isArticle: false,
  isInReaderMode: false,
  lastAccessed: 12345678,
  pinned: false,
  url: 'https://www.example.com',
  windowId: 1,
};

describe('CleanupMarker', () => {
  afterEach(() => {
    store.dispatch(resetSettings());
    store.dispatch(clearExpressions({}));
    jest.clearAllTimers();
  });
  beforeEach(() => {
    when(global.browser.cookies.getAll).defaultResolvedValue([]);
  });

  it.each([
    undefined,
    '',
    'about:home',
    'chrome:newtab',
    'bad',
    'file:///tmp/page.html',
  ])('ignores unsupported URL %s', async (url) => {
    await CleanupMarker.register({ ...sampleTab, url });
    expect(global.browser.cookies.getAll).not.toHaveBeenCalled();
  });

  it('does not register a whitelisted site', async () => {
    store.dispatch(
      addExpression({
        expression: '*.example.com',
        listType: ListType.WHITE,
        storeId: Lib.WHITELIST_ID,
      }),
    );
    await CleanupMarker.register(sampleTab);
    expect(global.browser.cookies.set).not.toHaveBeenCalled();
  });

  it('preserves an existing marker', async () => {
    spyLib.getAllCookiesForDomain.mockResolvedValueOnce([
      { name: Lib.CADCOOKIENAME } as browser.Cookies.Cookie,
    ]);
    await CleanupMarker.register(sampleTab);
    expect(global.browser.cookies.set).not.toHaveBeenCalled();
  });

  it('creates a cleanup cookie with a random non-root path', async () => {
    await CleanupMarker.register({
      ...sampleTab,
      url: 'http://cookie.net',
    });
    expect(global.browser.cookies.set).toHaveBeenCalledTimes(1);
    const details = global.browser.cookies.set.mock.calls[0][0];
    expect(details.url).toBe('http://cookie.net');
    expect(details.storeId).toBeUndefined();
    expect(details.path).toMatch(/^\/.+/);
    expect(details.path).not.toBe('/');
  });

  it('puts the cookie of an incognito tab in the incognito store', async () => {
    await CleanupMarker.register({
      ...sampleTab,
      incognito: true,
      url: 'http://private.test',
    });
    expect(global.browser.cookies.set.mock.calls[0][0].storeId).toBe('1');
  });

  it('should share one cleanup cookie creation for the same scope', async () => {
    let resolveCookies!: (cookies: browser.Cookies.Cookie[]) => void;
    const cookies = new Promise<browser.Cookies.Cookie[]>((resolve) => {
      resolveCookies = resolve;
    });
    spyLib.getAllCookiesForDomain.mockReturnValueOnce(cookies);
    const tab = { ...sampleTab, url: 'http://single-flight.test' };

    const first = CleanupMarker.register(tab);
    const second = CleanupMarker.register(tab);
    await jest.advanceTimersByTimeAsync(0);
    resolveCookies([]);
    await Promise.all([first, second]);

    expect(spyLib.getAllCookiesForDomain).toHaveBeenCalledTimes(1);
    expect(global.browser.cookies.set).toHaveBeenCalledTimes(1);
  });

  it('should isolate regular and incognito registrations', async () => {
    await Promise.all([
      CleanupMarker.register({ ...sampleTab, url: 'http://scope.test' }),
      CleanupMarker.register({
        ...sampleTab,
        incognito: true,
        url: 'http://scope.test',
      }),
    ]);

    expect(global.browser.cookies.set).toHaveBeenCalledTimes(2);
  });

  it('should release cleanup scope after an error', async () => {
    spyLib.getAllCookiesForDomain
      .mockRejectedValueOnce(new Error('cookie query failed'))
      .mockResolvedValueOnce([]);
    const tab = { ...sampleTab, url: 'http://retry.test' };

    await expect(CleanupMarker.register(tab)).rejects.toThrow(
      'cookie query failed',
    );
    await CleanupMarker.register(tab);

    expect(global.browser.cookies.set).toHaveBeenCalledTimes(1);
  });
});
