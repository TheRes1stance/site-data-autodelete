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

import browser from 'webextension-polyfill';
import { SettingID } from '../typings/Enums';
import AlarmEvents from './AlarmEvents';
import { scheduleTabActionUpdate } from './BrowserActionService';
import CleanupMarker from './CleanupMarker';
import { recordKeptHost } from './KeptHosts';
import type { CookieChangeInfo } from './CookieEvents';
import { cadLog, createPartialTabInfo, getSetting } from './Libs';
import StoreUser from './StoreUser';

export default class TabEvents extends StoreUser {
  public static async onTabUpdate(
    tabId: number,
    changeInfo: browser.Tabs.OnUpdatedChangeInfoType & {
      cookieChanged?: CookieChangeInfo;
    },
    tab: browser.Tabs.Tab,
  ): Promise<void> {
    if (changeInfo.status !== 'complete' && !changeInfo.cookieChanged) return;

    const debug = getSetting(
      StoreUser.store.getState(),
      SettingID.DEBUG_MODE,
    ) as boolean;
    const partialTabInfo = createPartialTabInfo(tab);
    // Truncate ChangeInfo.favIconUrl as we have no use for it in debug.
    if (changeInfo.favIconUrl && debug) {
      changeInfo.favIconUrl = '***';
    }
    cadLog(
      {
        msg: 'TabEvents.onTabUpdate: cleanup marker check started and tab action update queued.',
        x: { tabId, changeInfo, partialTabInfo },
      },
      debug,
    );

    await Promise.all([
      CleanupMarker.register(tab),
      scheduleTabActionUpdate(tabId, StoreUser.store.getState),
      changeInfo.status === 'complete'
        ? recordKeptHost(StoreUser.store.getState(), tab)
        : undefined,
    ]);
  }

  public static cleanFromTabEvents = async () => {
    if (!getSetting(StoreUser.store.getState(), SettingID.ACTIVE_MODE)) {
      return;
    }

    await AlarmEvents.scheduleActiveModeCleanup();
  };
}
