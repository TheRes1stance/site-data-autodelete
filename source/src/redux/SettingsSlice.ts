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
import {
  createAction,
  createSlice,
  isAnyOf,
  type PayloadAction,
} from '@reduxjs/toolkit';
import { SettingID } from '../typings/Enums';
import type { MapToSettingObject, Setting } from '../typings/Global';
import { ReduxConstants } from './ReduxConstants';
import { resetAll } from './SharedActions';

const initialState: MapToSettingObject = {
  [SettingID.ACTIVE_MODE]: {
    name: SettingID.ACTIVE_MODE,
    value: false,
  },
  [SettingID.STARTUP_CLEANUP]: {
    name: SettingID.STARTUP_CLEANUP,
    value: false,
  },
  [SettingID.CLEAN_OPEN_TABS_STARTUP]: {
    name: SettingID.CLEAN_OPEN_TABS_STARTUP,
    value: false,
  },
  [SettingID.CLEAN_EXPIRED]: {
    name: SettingID.CLEAN_EXPIRED,
    value: false,
  },
  [SettingID.DEBUG_MODE]: {
    name: SettingID.DEBUG_MODE,
    value: false,
  },
  [SettingID.CLEAN_DELAY]: {
    name: SettingID.CLEAN_DELAY,
    value: 15,
  },
  [SettingID.KEEP_DEFAULT_ICON]: {
    name: SettingID.KEEP_DEFAULT_ICON,
    value: false,
  },
  [SettingID.NOTIFY_MANUAL]: {
    name: SettingID.NOTIFY_MANUAL,
    value: true,
  },
  [SettingID.NOTIFY_DURATION]: {
    name: SettingID.NOTIFY_DURATION,
    value: 3,
  },
  [SettingID.NOTIFY_AUTO]: {
    name: SettingID.NOTIFY_AUTO,
    value: true,
  },
  [SettingID.NUM_COOKIES_ICON]: {
    name: SettingID.NUM_COOKIES_ICON,
    value: true,
  },
  [SettingID.STAT_LOGGING]: {
    name: SettingID.STAT_LOGGING,
    value: true,
  },
};

const actions = {
  resetSettings: createAction(ReduxConstants.RESET_SETTINGS),
  resetAll,
};

const settingsSlice = createSlice({
  name: 'settings',
  initialState,
  reducers: {
    updateSetting: (state, action: PayloadAction<Setting>) => {
      const newObject = {
        ...state,
      };
      newObject[action.payload.name] = {
        ...action.payload,
      };
      return newObject;
    },
  },
  extraReducers: (builder) => {
    builder
      .addMatcher(
        isAnyOf(actions.resetAll, actions.resetSettings),
        () => initialState,
      )
      .addDefaultCase((state) => state);
  },
});

export const { updateSetting, resetSettings } = {
  ...settingsSlice.actions,
  ...actions,
};

export { initialState };

export const selectSettings = settingsSlice.selectSlice;

export const selectSettingValues = <TSettingIDs extends Array<SettingID>>(
  state: MapToSettingObject,
  ...settingIDs: TSettingIDs
) => {
  const selectedSettings = {} as {
    [K in TSettingIDs[number]]: Setting['value'];
  };
  settingIDs.forEach((id) => {
    if (state[id]) {
      selectedSettings[id as TSettingIDs[number]] = state[id].value;
    }
  });
  return selectedSettings;
};

export default settingsSlice.reducer;
