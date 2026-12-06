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
import {
  createAction,
  createAsyncThunk,
  type ActionCreator,
  type ThunkAction,
  type UnknownAction,
} from '@reduxjs/toolkit';
import browser from 'webextension-polyfill';
import { checkIfProtected } from '../services/BrowserActionService';
import {
  cleanCookiesOperation,
  cleanSiteDataExceptWhitelist,
} from '../services/CleanupService';
import {
  getSetting,
  normalizeWhitelistEntry,
  showNotification,
  sleep,
  WHITELIST_ID,
} from '../services/Libs';
import type { ActivityLog, CleanupProperties } from '../typings/Cleanup';
import { CleanupTrigger, ListType, SettingID } from '../typings/Enums';
import type {
  Expression,
  Setting,
  StoreIdToExpressionList,
} from '../typings/Global';
import { addActivity } from './ActivityLogSlice';
import { incrementCookieDeletedCounter } from './CookieDeletedCounterSlices';
import {
  addExpression as addExpressionAction,
  clearExpressions as clearExpressionsAction,
  removeExpression as removeExpressionAction,
  updateExpression as updateExpressionAction,
} from './ListsSlice';
import { ReduxConstants } from './ReduxConstants';
import {
  initialState as initialSettings,
  updateSetting,
} from './SettingsSlice';
import type { State } from './Store';

// Those actions can only work in background scripts. To use them in the UI,
// invoke their UI versions. webext-redux will dispatch these thunk actions through aliases.

/** Puts an entry in the whitelist's form (see normalizeWhitelistEntry). */
const toWhitelistEntry = (payload: Expression): Expression => ({
  ...(payload.id !== undefined && { id: payload.id }),
  expression: normalizeWhitelistEntry(payload.expression),
  listType: ListType.WHITE,
  storeId: WHITELIST_ID,
});

export const addExpression: ActionCreator<
  ThunkAction<void, State, unknown, UnknownAction>,
  [Expression]
> = (payload) => (dispatch, getState) => {
  dispatch(addExpressionAction(toWhitelistEntry(payload)));
  checkIfProtected(getState());
};

export const clearExpressions: ActionCreator<
  ThunkAction<void, State, unknown, UnknownAction>,
  [StoreIdToExpressionList]
> = (payload) => (dispatch, getState) => {
  dispatch(clearExpressionsAction(payload));
  checkIfProtected(getState());
};

export const removeExpression: ActionCreator<
  ThunkAction<void, State, unknown, UnknownAction>,
  [Expression]
> = (payload) => (dispatch, getState) => {
  dispatch(removeExpressionAction({ ...payload, storeId: WHITELIST_ID }));
  checkIfProtected(getState());
};

export const updateExpression: ActionCreator<
  ThunkAction<void, State, unknown, UnknownAction>,
  [Expression]
> = (payload) => (dispatch, getState) => {
  const entry = toWhitelistEntry(payload);
  const duplicate = (getState().lists[WHITELIST_ID] ?? []).some(
    (e) => e.expression === entry.expression && e.id !== entry.id,
  );
  // Editing an entry into one that already exists just drops it.
  dispatch(
    duplicate ? removeExpressionAction(entry) : updateExpressionAction(entry),
  );
  checkIfProtected(getState());
};

// Validates the setting object and adds missing settings if it doesn't already exist in the initialState
export const validateSettings: ActionCreator<
  ThunkAction<void, State, unknown, UnknownAction>
> = () => (dispatch, getState) => {
  const { settings } = getState();
  const settingKeys = Object.keys(settings);
  const initialSettingKeys = Object.keys(initialSettings);

  settingKeys.forEach((k) => {
    // Properties in a individual setting do not match up.  Repopulate from the default one and reuse existing value
    if (
      initialSettings[k] !== undefined &&
      Object.keys(settings[k]).length !== Object.keys(initialSettings[k]).length
    ) {
      dispatch(
        updateSetting({
          ...initialSettings[k],
          value: settings[k].value,
        }),
      );
    }
  });

  // Missing a setting
  if (settingKeys.length !== initialSettingKeys.length) {
    initialSettingKeys.forEach((k) => {
      if (settings[k] === undefined) {
        dispatch(updateSetting(initialSettings[k]));
      }
    });
  }

  function disableSettingIfTrue(s: Setting) {
    if (s && s.value) {
      dispatch(
        updateSetting({
          ...s,
          value: false,
        }),
      );
    }
  }

  // Minimum 1 second autoclean delay.
  if ((settings[SettingID.CLEAN_DELAY].value as number) < 1) {
    dispatch(
      updateSetting({
        name: SettingID.CLEAN_DELAY,
        value: 1,
      }),
    );
  }
  // Maximum 2147483 seconds due to signed 32-bit Integer (ms x 1000)
  if ((settings[SettingID.CLEAN_DELAY].value as number) > 2147483) {
    dispatch(
      updateSetting({
        name: SettingID.CLEAN_DELAY,
        value: 2147483,
      }),
    );
  }

  // If show cookie count in badge is disabled, force change icon color instead
  if (
    !settings[SettingID.NUM_COOKIES_ICON].value &&
    settings[SettingID.KEEP_DEFAULT_ICON].value
  ) {
    disableSettingIfTrue(settings[SettingID.KEEP_DEFAULT_ICON]);
  }
};

/**
 * Counts, logs and announces a finished cleanup.
 * @param deletedCookieDomains Sites whose cookies were removed (for the notification).
 */
const reportCleanup = async (
  dispatch: (action: UnknownAction) => unknown,
  state: State,
  log: Omit<ActivityLog, 'id'>,
  deletedCookieDomains: string[],
) => {
  const { browsingDataCleanup, recentlyCleaned, siteDataCleaned } = log;
  const statLogging = getSetting(state, SettingID.STAT_LOGGING);

  if (recentlyCleaned !== 0 && statLogging) {
    dispatch(incrementCookieDeletedCounter(recentlyCleaned));
  }
  if ((recentlyCleaned !== 0 || siteDataCleaned) && statLogging) {
    dispatch(addActivity(log));
  }
  if (!getSetting(state, SettingID.NOTIFY_AUTO)) return;

  const siteDataDomains = new Set<string>(
    Object.values(browsingDataCleanup ?? {}).flatMap((d) => d ?? []),
  );
  const domainsAll = new Set<string>(siteDataDomains);
  Object.values(log.storeIds).forEach((v) => {
    v.forEach((d) => domainsAll.add(d.cookie.hostname));
  });
  const duration = getSetting(state, SettingID.NOTIFY_DURATION) as number;

  if (deletedCookieDomains.length > 0) {
    const notifyMessage = browser.i18n.getMessage('notificationContent', [
      recentlyCleaned.toString(),
      domainsAll.size.toString(),
      deletedCookieDomains.slice(0, 5).join(', '),
    ]);
    showNotification({
      duration,
      msg:
        deletedCookieDomains.length > 5 ? `${notifyMessage}, …` : notifyMessage,
      title: browser.i18n.getMessage('notificationTitle'),
    });
    await sleep(750);
  }
  // A generic 'Site Data' notification with all domains.
  if (
    siteDataCleaned &&
    (siteDataDomains.size > 0 || log.siteDataAllExceptWhitelist)
  ) {
    showNotification({
      duration,
      msg: browser.i18n.getMessage('activityLogSiteDataDomainsText', [
        browser.i18n.getMessage('siteDataText'),
        log.siteDataAllExceptWhitelist
          ? browser.i18n.getMessage('allSitesExceptWhitelistText')
          : Array.from(siteDataDomains).join(', '),
      ]),
      title: browser.i18n.getMessage('notificationTitleSiteData'),
    });
    await sleep(750);
  }
};

/** Cleans the cookies and site data of sites that are not whitelisted. */
export const cookieCleanup = createAsyncThunk(
  'actions/background/cookieCleanup',
  async (
    options: CleanupProperties = {
      ignoreOpenTabs: false,
    },
    { dispatch, getState },
  ) => {
    const state = getState() as State;
    const cleanupDoneObject = await cleanCookiesOperation(state, options);
    if (!cleanupDoneObject) return;
    const { setOfDeletedDomainCookies, cachedResults } = cleanupDoneObject;
    await reportCleanup(
      dispatch,
      state,
      cachedResults,
      setOfDeletedDomainCookies,
    );
  },
);

export const handleStartUp = createAction(ReduxConstants.ON_STARTUP);

/**
 * Cleans the cookies and all other site data of every site that is not
 * whitelisted, as one log entry. Runs at browser start when enabled, and
 * from the popup.
 */
export const startupCleanup = createAsyncThunk(
  'actions/background/startupCleanup',
  async (
    options: { ignoreOpenTabs: boolean; trigger?: CleanupTrigger },
    { dispatch, getState },
  ) => {
    const state = getState() as State;
    const { cachedResults, setOfDeletedDomainCookies } =
      await cleanCookiesOperation(state, {
        ignoreOpenTabs: options.ignoreOpenTabs,
        trigger: options.trigger ?? CleanupTrigger.ManualExceptWhitelist,
      });
    const exceptWhitelist = await cleanSiteDataExceptWhitelist(
      state,
      options.ignoreOpenTabs,
    );
    // The site data of every site except the whitelist went at once.
    const removedAll = Object.keys(exceptWhitelist ?? {}).length > 0;
    await reportCleanup(
      dispatch,
      state,
      {
        ...cachedResults,
        siteDataCleaned: removedAll || cachedResults.siteDataCleaned,
        siteDataAllExceptWhitelist: removedAll,
      },
      setOfDeletedDomainCookies,
    );
  },
);
