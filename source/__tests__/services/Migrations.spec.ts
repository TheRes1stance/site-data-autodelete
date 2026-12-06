import {
  migrateGreylist,
  migrateWhitelist,
} from '../../src/services/Migrations';
import { configureWrapStore } from '../../src/redux/Store';
import { ListType, SettingID } from '../../src/typings/Enums';
import type { State } from '../../src/redux/Store';
import type { Expression } from '../../src/typings/Global';
import { initialState } from '../__mock__/initialState';

const exp = (expression: string, listType: ListType, storeId = 'default') =>
  ({
    expression,
    listType,
    id: `${listType}-${expression}`,
    storeId,
  }) as Expression;

const run = (lists: State['lists'], oldRestartCleanup?: boolean) => {
  const dispatched: { type: string; payload: unknown }[] = [];
  const state = {
    ...initialState,
    lists,
    settings: {
      ...initialState.settings,
      ...(oldRestartCleanup === undefined
        ? {}
        : {
            enableGreyListCleanup: {
              name: 'enableGreyListCleanup',
              value: oldRestartCleanup,
            },
          }),
    },
  } as State;
  migrateGreylist({
    getState: () => state,
    dispatch: (a) => {
      dispatched.push(a as { type: string; payload: unknown });
      return a;
    },
  });
  return dispatched;
};

const settingValue = (
  actions: { type: string; payload: unknown }[],
  name: string,
) =>
  actions
    .filter((a) => a.type.endsWith('updateSetting'))
    .map((a) => a.payload as { name: string; value: unknown })
    .find((p) => p.name === name)?.value;

describe('migrateGreylist()', () => {
  it('should do nothing without greylist entries', () => {
    expect(run({ default: [exp('a.com', ListType.WHITE)] }, true)).toEqual([]);
  });

  it('should turn the greylist "*" setup into browser start cleanup only', () => {
    const actions = run(
      {
        default: [exp('a.com', ListType.WHITE), exp('*', ListType.GREY)],
        'firefox-container-1': [
          exp('b.com', ListType.GREY, 'firefox-container-1'),
        ],
      },
      true,
    );
    expect(settingValue(actions, SettingID.STARTUP_CLEANUP)).toBe(true);
    expect(settingValue(actions, SettingID.ACTIVE_MODE)).toBe(false);
    const removed = actions
      .filter((a) => a.type === 'REMOVE_EXPRESSION')
      .map((a) => (a.payload as Expression).expression);
    expect(removed.sort()).toEqual(['*', 'b.com']);
  });

  it('should keep tab-close cleaning when the greylist held only some sites', () => {
    const actions = run({ default: [exp('a.com', ListType.GREY)] });
    expect(settingValue(actions, SettingID.STARTUP_CLEANUP)).toBe(true);
    expect(settingValue(actions, SettingID.ACTIVE_MODE)).toBeUndefined();
  });

  it('should not enable browser start cleanup if restart cleanup was off', () => {
    const actions = run({ default: [exp('a.com', ListType.GREY)] }, false);
    expect(settingValue(actions, SettingID.STARTUP_CLEANUP)).toBeUndefined();
  });
});

describe('migrateWhitelist()', () => {
  it('merges all lists into one list of sites that cover subdomains, with one entry for local files', () => {
    const store = configureWrapStore({
      ...initialState,
      lists: {
        default: [
          {
            ...exp('google.com', ListType.WHITE),
            cleanSiteData: ['Cache'],
            cookieNames: ['sid'],
            cleanAllCookies: false,
          } as Expression,
          exp('*.a.com', ListType.WHITE),
          exp('_Default:WHITE', ListType.WHITE),
          exp('file:///Users/x/build', ListType.WHITE),
          exp('file:///Users/x/other', ListType.WHITE),
          exp('/^re\\.test$/', ListType.WHITE),
          exp('grey.com', ListType.GREY),
        ],
        private: [exp('www.b.com', ListType.WHITE, 'private')],
        'firefox-container-1': [
          exp('https://c.com/path', ListType.WHITE, 'firefox-container-1'),
          exp('google.com', ListType.WHITE, 'firefox-container-1'),
        ],
      },
    });
    migrateWhitelist(store);
    const { lists } = store.getState();
    expect(Object.keys(lists)).toEqual(['default']);
    expect(lists.default.map((e) => e.expression)).toEqual([
      '/^re\\.test$/',
      '*.a.com',
      '*.b.com',
      '*.c.com',
      'file://',
      '*.google.com',
    ]);
    expect(lists.default[5]).toEqual({
      expression: '*.google.com',
      id: expect.any(String),
      listType: ListType.WHITE,
      storeId: 'default',
    });
  });

  it('can run again on a converted list', () => {
    const store = configureWrapStore({
      ...initialState,
      lists: {
        default: [
          exp('*.a.com', ListType.WHITE),
          exp('file://', ListType.WHITE),
        ],
      },
    });
    const before = store.getState().lists;
    migrateWhitelist(store);
    migrateWhitelist(store);
    // Already in the current form: left untouched, ids included.
    expect(store.getState().lists).toBe(before);
    expect(store.getState().lists.default.map((e) => e.expression)).toEqual([
      '*.a.com',
      'file://',
    ]);
  });
});
