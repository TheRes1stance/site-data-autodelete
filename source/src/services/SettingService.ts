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

import StoreUser from './StoreUser';
import { validateSettings } from '../redux/BackgroundActions';
import { isCleaningEnabled } from './Libs';
import { checkIfProtected, setGlobalIcon } from './BrowserActionService';
import { SettingID } from '../typings/Enums';
import type { MapToSettingObject } from '../typings/Global';
import browser from 'webextension-polyfill';

export default class SettingService extends StoreUser {
  public static init(): void {
    SettingService.current = StoreUser.store.getState().settings;
    SettingService.isInitialized = true;
  }

  public static async onSettingsChange(): Promise<void> {
    if (!SettingService.isInitialized) {
      SettingService.init();
    }
    const previous = SettingService.current;
    SettingService.current = StoreUser.store.getState().settings;

    // The toolbar icon is grey only while both kinds of automatic cleaning are off.
    if (SettingService.hasNewValue(previous, SettingID.STARTUP_CLEANUP)) {
      await setGlobalIcon(isCleaningEnabled(StoreUser.store.getState()));
    }

    // Active Mode (Automatic Cleanup) changes
    if (SettingService.hasNewValue(previous, SettingID.ACTIVE_MODE)) {
      const active = SettingService.getCurrent(
        SettingID.ACTIVE_MODE,
      ) as boolean;
      if (!active) {
        await browser.alarms.clear('activeModeAlarm');
      }
      await setGlobalIcon(isCleaningEnabled(StoreUser.store.getState()));
    }

    await checkIfProtected(StoreUser.store.getState());

    // Validate Settings Again
    StoreUser.store.dispatch(validateSettings());
  }

  private static getCurrent(s: SettingID): boolean | number | string {
    return SettingService.current[s].value;
  }

  private static hasNewValue(p: MapToSettingObject, s: SettingID): boolean {
    return p[s].value !== SettingService.current[s].value;
  }

  protected static current: MapToSettingObject;
  protected static delaySave = false;
  protected static isInitialized = false;
}
