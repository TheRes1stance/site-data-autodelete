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

import { ActivityLog } from '../../src/typings/Cleanup';
import { ListType, SettingID } from '../../src/typings/Enums';
import { Expression, StoreIdToExpressionList } from '../../src/typings/Global';

import activityLog, {
  addActivity,
  removeActivity,
  clearActivities,
} from '../../src/redux/ActivityLogSlice';
import cache from '../../src/redux/CacheSlice';
import cookieDeletedCounterReducers, {
  incrementCookieDeletedCounter,
  resetCookieDeletedCounter,
} from '../../src/redux/CookieDeletedCounterSlices';
import lists, {
  expression,
  expressions,
  addExpression,
  removeExpression,
  updateExpression,
  clearExpressions,
} from '../../src/redux/ListsSlice';
import settings, {
  initialState as initialSettings,
  updateSetting,
  resetSettings,
} from '../../src/redux/SettingsSlice';

import { resetAll } from '../../src/redux/SharedActions';
import { handleStartUp } from '../../src/redux/BackgroundActions';

const { cookieDeletedCounterSession, cookieDeletedCounterTotal } =
  cookieDeletedCounterReducers;

const mockExpression: Expression = {
  expression: '',
  listType: ListType.WHITE,
  storeId: 'default',
};

describe('Reducer', () => {
  describe('activityLog', () => {
    const log1: ActivityLog = {
      id: 'log1',
      dateTime: 'Thu Jan 10 2019 08:00:00 GMT-0800 (Pacific Standard Time)',
      recentlyCleaned: 0,
      storeIds: {
        test: [],
      },
      browsingDataCleanup: {},
      siteDataCleaned: false,
    };
    const log2: Omit<ActivityLog, 'id'> = {
      dateTime: 'Thu Jan 11 2019 08:00:00 GMT-0800 (Pacific Standard Time)',
      recentlyCleaned: 0,
      storeIds: {
        test: [],
      },
      browsingDataCleanup: {},
      siteDataCleaned: false,
    };
    const state: ActivityLog[] = [log1];

    it('should be removed', () => {
      const result = activityLog(state, removeActivity(log1));
      expect(result.length).toBe(0);
    });

    it('should be removed when clearing logs', () => {
      const result = activityLog(state, clearActivities());
      expect(result).toHaveLength(0);
    });

    it('should be added to the front', () => {
      const result = activityLog(state, addActivity(log2));
      expect(result).toEqual([
        {
          ...log2,
          id: expect.any(String),
        },
        log1,
      ]);
    });

    it('should not be added because no storeIds', () => {
      const result = activityLog(
        state,
        addActivity({
          ...log2,
          storeIds: {},
        }),
      );
      expect(result).toEqual([log1]);
    });
    it('should return empty array on RESET_ALL', () => {
      const result = activityLog(state, resetAll());
      expect(result).toHaveLength(0);
    });
  });
  describe('cookieDeletedCounterTotal', () => {
    const state = 5;

    it('should return 0 through RESET_COOKIE_DELETED_COUNTER', () => {
      const newState = cookieDeletedCounterTotal(
        state,
        resetCookieDeletedCounter(),
      );
      expect(newState).toBe(0);
    });
    it('should return 0 through RESET_ALL', () => {
      const newState = cookieDeletedCounterTotal(state, resetAll());
      expect(newState).toBe(0);
    });
    it('should return 6', () => {
      const newState = cookieDeletedCounterTotal(
        state,
        incrementCookieDeletedCounter(),
      );
      expect(newState).toBe(6);
    });
    it('should return 10', () => {
      const newState = cookieDeletedCounterTotal(
        state,
        incrementCookieDeletedCounter(5),
      );
      expect(newState).toBe(10);
    });
    it('should return 1 if nothing was given', () => {
      const newState = cookieDeletedCounterTotal(
        undefined,
        incrementCookieDeletedCounter(),
      );
      expect(newState).toBe(1);
    });
  });

  describe('cookieDeletedCounterSession', () => {
    const state = 5;

    it('should return 0 on RESET_COOKIE_DELETED_COUNTER', () => {
      const newState = cookieDeletedCounterSession(
        state,
        resetCookieDeletedCounter(),
      );
      expect(newState).toBe(0);
    });
    it('should return 0 on RESET_ALL', () => {
      const newState = cookieDeletedCounterSession(state, resetAll());
      expect(newState).toBe(0);
    });
    it('should return 0 on start up', () => {
      const newState = cookieDeletedCounterSession(state, handleStartUp());
      expect(newState).toBe(0);
    });
    it('should return 6', () => {
      const newState = cookieDeletedCounterSession(
        state,
        incrementCookieDeletedCounter(),
      );
      expect(newState).toBe(6);
    });
    it('should return 10', () => {
      const newState = cookieDeletedCounterSession(
        state,
        incrementCookieDeletedCounter(5),
      );
      expect(newState).toBe(10);
    });
  });

  describe('lists', () => {
    const state: StoreIdToExpressionList = {
      default: [
        {
          expression: '*.messenger.com',
          id: 'SyZbDbC1dW',
          listType: ListType.WHITE,
          storeId: 'default',
        },
        {
          expression: '*.facebook.com',
          id: 'B1eWwWRJOb',
          listType: ListType.WHITE,
          storeId: 'default',
        },
      ],
    };

    it('adds an entry with an id', () => {
      const newState = lists(
        {},
        addExpression({ ...mockExpression, expression: '*.google.com' }),
      );
      expect(newState.default).toEqual([
        {
          expression: '*.google.com',
          id: expect.any(String),
          listType: ListType.WHITE,
          storeId: 'default',
        },
      ]);
    });

    it('stores only the expression, never options of older versions', () => {
      const newState = lists(
        {},
        addExpression({
          ...mockExpression,
          expression: '*.google.com',
          listType: ListType.GREY,
          cleanSiteData: ['Cache'],
          cookieNames: ['sid'],
        } as Expression),
      );
      expect(newState.default[0]).toEqual({
        expression: '*.google.com',
        id: expect.any(String),
        listType: ListType.WHITE,
        storeId: 'default',
      });
    });

    it('ignores an entry that already exists', () => {
      const newState = lists(
        state,
        addExpression({ ...mockExpression, expression: '*.facebook.com' }),
      );
      expect(newState.default).toHaveLength(2);
    });

    it('sorts entries by site name, ignoring "*."', () => {
      const newState = lists(
        state,
        addExpression({ ...mockExpression, expression: 'file:///tmp' }),
      );
      expect(newState.default.map((e) => e.expression)).toEqual([
        '*.facebook.com',
        'file:///tmp',
        '*.messenger.com',
      ]);
    });

    it('removes an entry by id', () => {
      const newState = lists(
        state,
        removeExpression({ id: 'SyZbDbC1dW', storeId: 'default' }),
      );
      expect(newState.default.map((e) => e.expression)).toEqual([
        '*.facebook.com',
      ]);
    });

    it('updates an entry', () => {
      const newState = lists(
        state,
        updateExpression({
          ...mockExpression,
          expression: '*.github.com',
          id: 'SyZbDbC1dW',
        }),
      );
      expect(newState.default.map((e) => e.expression)).toEqual([
        '*.facebook.com',
        '*.github.com',
      ]);
    });

    it('should return an empty object if CLEAR_EXPRESSIONS was called.', () => {
      expect(lists(state, clearExpressions({}))).toEqual({});
    });

    it('should remove the list if its last entry was removed.', () => {
      const newState = lists(
        { default: [state.default[0]] },
        removeExpression(state.default[0]),
      );
      expect(newState).toEqual({});
    });
  });

  describe('expression', () => {
    it('should return unchanged expression if expression is not being updated.', () => {
      const newState = expression(
        { ...mockExpression },
        addExpression({
          ...mockExpression,
          expression: 'unchanged',
        }),
      );
      expect(newState).toEqual(mockExpression);
    });
    it('should use default empty expression if none was given', () => {
      const newState = expression(
        undefined,
        addExpression({ ...mockExpression }),
      );
      expect(newState).toEqual({ ...mockExpression, id: '1' });
    });
  });

  describe('expressions', () => {
    const state = [mockExpression];
    it('should return empty if Reset All was triggered.', () => {
      const newState = expressions(state, resetAll());
      expect(newState.length).toBe(0);
    });
    it('should return unchanged if action type is not matched', () => {
      const newState = expressions(state, handleStartUp());
      expect(newState).toEqual(state);
    });
  });

  describe('cache', () => {
    const state = {
      platformOs: 'linux',
    };
    it('should return empty object only if RESET_ALL was triggered', () => {
      const newState = cache(state, resetAll());
      expect(newState).toEqual({});
    });
  });

  describe('settings', () => {
    it('should update settings accordingly', () => {
      const newState = settings(
        initialSettings,
        updateSetting({
          name: SettingID.ACTIVE_MODE,
          value: true,
        }),
      );
      expect(newState[SettingID.ACTIVE_MODE]).toEqual(
        expect.objectContaining({
          name: SettingID.ACTIVE_MODE,
          value: true,
        }),
      );
    });
    it('should reset settings to initial via RESET_ALL', () => {
      const newState = settings(
        {
          ...initialSettings,
          [SettingID.ACTIVE_MODE]: {
            name: SettingID.ACTIVE_MODE,
            value: true,
          },
        },
        resetAll(),
      );
      expect(newState).toStrictEqual(initialSettings);
    });
    it('should reset settings to initial via RESET_SETTINGS', () => {
      const newState = settings(
        {
          ...initialSettings,
          [SettingID.ACTIVE_MODE]: {
            name: SettingID.ACTIVE_MODE,
            value: true,
          },
        },
        resetSettings(),
      );
      expect(newState).toStrictEqual(initialSettings);
    });
  });
});
