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
import AlarmEvents from '../../src/services/AlarmEvents';

import * as Lib from '../../src/services/Libs';
import StoreUser from '../../src/services/StoreUser';
import TabEvents from '../../src/services/TabEvents';

import { addCache } from '../../src/redux/CacheSlice';
import { SettingID } from '../../src/typings/Enums';
import { resetSettings, updateSetting } from '../../src/redux/SettingsSlice';

import { initialState } from '../__mock__/initialState';

const spyAlarmEvents = global.generateSpies(AlarmEvents);

const spyLib = global.generateSpies(Lib);
const spyTabEvents = global.generateSpies(TabEvents);

jest.useFakeTimers();

const store: Store<State> = configureWrapStore(initialState);
StoreUser.init(store);

class TestStore extends StoreUser {
  public static addCache(payload: any) {
    StoreUser.store.dispatch(addCache(payload));
  }

  public static changeSetting(
    name: SettingID,
    value: string | boolean | number,
  ) {
    StoreUser.store.dispatch(updateSetting({ name, value }));
  }

  public static resetSetting() {
    StoreUser.store.dispatch(resetSettings());
  }
}

const sampleChangeInfo: browser.Tabs.OnUpdatedChangeInfoType = {
  discarded: false,
  favIconUrl: 'sample',
  status: 'loading|complete',
  title: 'newTitle',
  url: 'sampleURL',
};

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

describe('TabEvents', () => {
  beforeAll(() => {
    jest.mocked(global.browser.action.getTitle).mockResolvedValue('');
    when(global.browser.cookies.getAll).defaultResolvedValue([]);
    when(global.browser.runtime.getManifest)
      .calledWith()
      .mockReturnValue({ version: '0.12.34' } as never);
    spyLib.getAllCookiesForDomain.mockResolvedValue([]);
    // Required so the actual cleaning functions being awaited won't run.
    when(spyAlarmEvents.scheduleActiveModeCleanup)
      .calledWith()
      .mockReturnValue(undefined as never);
  });

  afterEach(() => {
    jest.clearAllTimers();
    TestStore.resetSetting();
  });

  describe('onTabUpdate', () => {
    const completeChange = {
      ...sampleChangeInfo,
      status: 'complete' as const,
    };

    it('should ignore updates that are neither complete nor cookie changes', async () => {
      await TabEvents.onTabUpdate(0, { title: 'changed' }, sampleTab);
      expect(global.browser.tabs.get).not.toHaveBeenCalled();
      expect(spyLib.getAllCookiesForDomain).not.toHaveBeenCalled();
    });

    it('should preserve the old site marker but update the current navigation', async () => {
      const oldTab = {
        ...sampleTab,
        id: 4,
        status: 'complete' as const,
        url: 'https://old.test',
      };
      const currentTab = {
        ...sampleTab,
        id: 4,
        status: 'complete' as const,
        url: 'https://current.test',
      };
      when(global.browser.tabs.get).calledWith(4).mockResolvedValue(currentTab);

      const oldUpdate = TabEvents.onTabUpdate(4, completeChange, oldTab);
      const currentUpdate = TabEvents.onTabUpdate(
        4,
        completeChange,
        currentTab,
      );
      await jest.advanceTimersByTimeAsync(750);
      await Promise.all([oldUpdate, currentUpdate]);

      expect(global.browser.cookies.set).toHaveBeenCalledTimes(2);
      expect(
        global.browser.cookies.set.mock.calls.map(([details]) => details.url),
      ).toEqual(
        expect.arrayContaining(['https://old.test', 'https://current.test']),
      );
      expect(global.browser.action.setTitle).toHaveBeenCalledTimes(1);
      expect(spyLib.getAllCookiesForDomain).toHaveBeenCalledWith(
        expect.anything(),
        currentTab,
      );
      expect(global.browser.action.setTitle).toHaveBeenCalledWith(
        expect.objectContaining({ tabId: 4 }),
      );
    });

    it('should sanitize favIconUrl when a complete update is logged', async () => {
      TestStore.changeSetting(SettingID.DEBUG_MODE, true);
      const currentTab = {
        ...sampleTab,
        id: 9,
        status: 'complete' as const,
      };
      const changeInfo = { ...completeChange };
      when(global.browser.tabs.get).calledWith(9).mockResolvedValue(currentTab);

      const update = TabEvents.onTabUpdate(9, changeInfo, currentTab);
      expect(changeInfo.favIconUrl).toBe('***');
      await jest.advanceTimersByTimeAsync(750);
      await update;
    });
  });

  describe('cleanFromTabEvents', () => {
    afterAll(() => {
      global.browser.alarms.get.mockRestore();
    });

    it('should do nothing if activeMode is disabled', async () => {
      await TabEvents.cleanFromTabEvents();
      expect(spyAlarmEvents.scheduleActiveModeCleanup).not.toHaveBeenCalled();
    });

    it('should create an "alarm" for cleaning when activeMode is enabled', async () => {
      when(global.browser.alarms.get)
        .calledWith('activeModeAlarm')
        .mockResolvedValue(undefined as never);
      TestStore.changeSetting(SettingID.ACTIVE_MODE, true);
      TestStore.changeSetting(SettingID.CLEAN_DELAY, 1);
      await TabEvents.cleanFromTabEvents();
      expect(spyAlarmEvents.scheduleActiveModeCleanup).toHaveBeenCalledTimes(1);
    });
  });
});
