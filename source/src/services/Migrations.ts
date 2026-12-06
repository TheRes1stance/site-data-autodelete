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
import type { UnknownAction } from '@reduxjs/toolkit';
import {
  addExpression,
  clearExpressions,
  removeExpression,
} from '../redux/ListsSlice';
import { updateSetting } from '../redux/SettingsSlice';
import type { State } from '../redux/Store';
import { ListType, SettingID } from '../typings/Enums';
import type { Expression } from '../typings/Global';
import { normalizeWhitelistEntry, WHITELIST_ID } from './Libs';

/**
 * The greylist (from Cookie AutoDelete) is gone. Its entries are dropped.
 * A greylist that held "*" kept every site until the browser restarted, so cleaning on tab close
 * did nothing: that is kept by turning tab-close cleaning off. If the old
 * browser restart cleanup was on, the new browser start cleanup takes over.
 */
export const migrateGreylist = (store: {
  getState: () => State;
  dispatch: (action: UnknownAction) => unknown;
}): void => {
  const state = store.getState();
  const greyEntries = Object.values(state.lists)
    .flat()
    .filter((exp) => exp.listType === ListType.GREY);
  if (greyEntries.length === 0) return;
  const oldRestartCleanup = state.settings['enableGreyListCleanup']?.value;
  if (oldRestartCleanup !== false) {
    store.dispatch(
      updateSetting({ name: SettingID.STARTUP_CLEANUP, value: true }),
    );
  }
  if (greyEntries.some((exp) => exp.expression.trim() === '*')) {
    store.dispatch(
      updateSetting({ name: SettingID.ACTIVE_MODE, value: false }),
    );
  }
  greyEntries.forEach((exp) => store.dispatch(removeExpression(exp)));
};

/**
 * The whitelist is a plain list of sites that keep everything, so
 * container and incognito lists are merged into one, per-entry options and
 * "_Default:" option entries are dropped, and every site entry covers its
 * subdomains ("google.com" becomes "*.google.com"). Run after
 * migrateGreylist.
 */
export const migrateWhitelist = (store: {
  getState: () => State;
  dispatch: (action: UnknownAction) => unknown;
}): void => {
  const { lists } = store.getState();
  const entries = new Set<string>();
  Object.values(lists)
    .flat()
    .forEach((exp: Expression) => {
      if (exp.listType === ListType.GREY) return;
      if (exp.expression.startsWith('_Default:')) return;
      const e = normalizeWhitelistEntry(exp.expression);
      if (e !== '') entries.add(e);
    });
  // Nothing to do if the list is already in the current form.
  const current = lists[WHITELIST_ID] ?? [];
  const plainKeys = ['expression', 'id', 'listType', 'storeId'];
  if (
    Object.keys(lists).every((k) => k === WHITELIST_ID) &&
    current.length === entries.size &&
    current.every(
      (e) =>
        entries.has(e.expression) &&
        Object.keys(e).every((k) => plainKeys.includes(k)),
    )
  ) {
    return;
  }
  store.dispatch(clearExpressions({}));
  entries.forEach((expression) =>
    store.dispatch(
      addExpression({
        expression,
        listType: ListType.WHITE,
        storeId: WHITELIST_ID,
      }),
    ),
  );
};
