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

import shortid from 'shortid';
import browser from 'webextension-polyfill';
import { SettingID } from '../typings/Enums';
import StoreUser from './StoreUser';
import {
  CADCOOKIENAME,
  isMarkerCookie,
  cadLog,
  createPartialTabInfo,
  getAllCookiesForDomain,
  getHostname,
  isAWebpage,
  returnMatchedExpressionObject,
  waitUntil,
} from './Libs';

// Only tracks running registrations; completed markers live in the cookie store.
const pendingRegistrations = new Map<string, Promise<void>>();

export default class CleanupMarker extends StoreUser {
  public static async register(tab: browser.Tabs.Tab): Promise<void> {
    if (!tab.url || !isAWebpage(tab.url) || tab.url.startsWith('file:')) {
      return;
    }
    const tabUrl = tab.url;

    const state = StoreUser.store.getState();
    const debugMode = state.settings[SettingID.DEBUG_MODE]?.value === true;
    // Whitelisted sites keep everything, so they need no marker.
    if (returnMatchedExpressionObject(state, getHostname(tabUrl))) return;

    const doRegister = async () => {
      const scopeKey = JSON.stringify([
        getHostname(tabUrl),
        tab.incognito ? '1' : '0',
      ]);

      const pending = pendingRegistrations.get(scopeKey);
      if (pending) {
        await pending;
        return;
      }

      const update = (async () => {
        const partialTabInfo = createPartialTabInfo(tab);
        const cookies = await getAllCookiesForDomain(
          StoreUser.store.getState(),
          tab,
        );
        if (!cookies || cookies.some((cookie) => isMarkerCookie(cookie.name))) {
          return;
        }

        const cookiesAttributes: browser.Cookies.SetDetailsType = {
          expirationDate: Math.floor(Date.now() / 1000 + 31557600),
          name: CADCOOKIENAME,
          // A random non-root path keeps this marker off ordinary requests
          // without exposing a stable extension-specific path.
          path: `/${shortid.generate()}`,
          ...(tab.incognito && { storeId: '1' }),
          url: tabUrl,
          value: CADCOOKIENAME,
        };
        await browser.cookies.set(cookiesAttributes);
        cadLog(
          {
            msg: 'CleanupMarker.register: Site registered for future browsing data cleanup.',
            x: { partialTabInfo, cadLSCookie: cookiesAttributes },
          },
          debugMode,
        );
      })();

      pendingRegistrations.set(scopeKey, update);
      try {
        await update;
      } finally {
        pendingRegistrations.delete(scopeKey);
      }
    };

    return waitUntil(doRegister());
  }
}
