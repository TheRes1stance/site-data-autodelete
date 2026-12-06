import { when } from 'jest-when';
import type * as browser from 'webextension-polyfill';
import {
  cookieCleanup,
  startupCleanup,
} from '../../src/redux/BackgroundActions';
import { configureWrapStore } from '../../src/redux/Store';
import { CleanupTrigger } from '../../src/typings/Enums';
import { initialState } from '../__mock__/initialState';

const rawCookie = (domain: string): browser.Cookies.Cookie => ({
  domain,
  firstPartyDomain: '',
  hostOnly: true,
  httpOnly: true,
  name: 'sid',
  path: '/',
  sameSite: 'no_restriction',
  secure: true,
  session: true,
  storeId: '0',
  value: 'value',
});

describe('cleanup actions', () => {
  beforeEach(() => {
    when(global.browser.runtime.getManifest).calledWith().mockReturnValue({
      version: '0.12.34',
      name: 'test',
      manifest_version: 3,
    });
    global.browser.i18n.getMessage.mockImplementation(
      (key: string) => key as never,
    );
    global.browser.extension.isAllowedIncognitoAccess.mockResolvedValue(
      false as never,
    );
    jest
      .mocked(global.browser.cookies.getAllCookieStores)
      .mockResolvedValue([]);
    when(global.browser.cookies.getAll)
      .calledWith({ storeId: '0', partitionKey: {} })
      .mockResolvedValue([rawCookie('gone.com')] as never);
    global.browser.cookies.remove.mockResolvedValue({} as never);
    global.browser.browsingData.remove.mockResolvedValue(undefined as never);
    global.browser.tabs.query.mockResolvedValue([] as never);
    (global.browser.storage.local.get as jest.Mock).mockResolvedValue({});
    global.browser.notifications.create.mockResolvedValue('id' as never);
  });

  it('logs a tab-close cleanup with its trigger', async () => {
    const store = configureWrapStore(initialState);
    await store.dispatch(
      cookieCleanup({
        ignoreOpenTabs: false,
        trigger: CleanupTrigger.TabClose,
      }),
    );
    const [entry] = store.getState().activityLog;
    expect(entry.trigger).toBe(CleanupTrigger.TabClose);
    expect(entry.recentlyCleaned).toBe(1);
    expect(entry.siteDataAllExceptWhitelist).toBeUndefined();
    expect(store.getState().cookieDeletedCounterTotal).toBe(1);
  });

  it('logs the browser start cleanup as one entry', async () => {
    const store = configureWrapStore(initialState);
    await store.dispatch(
      startupCleanup({
        ignoreOpenTabs: false,
        trigger: CleanupTrigger.Startup,
      }),
    );
    const log = store.getState().activityLog;
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({
      trigger: CleanupTrigger.Startup,
      recentlyCleaned: 1,
      siteDataCleaned: true,
      siteDataAllExceptWhitelist: true,
    });
    // Site data of the cleaned site, then of everything except the whitelist.
    expect(global.browser.browsingData.remove).toHaveBeenCalledTimes(2);
  });

  it('marks the popup button as "clean all except whitelist"', async () => {
    const store = configureWrapStore(initialState);
    await store.dispatch(startupCleanup({ ignoreOpenTabs: false }));
    expect(store.getState().activityLog[0].trigger).toBe(
      CleanupTrigger.ManualExceptWhitelist,
    );
  });

  it('logs nothing when the log is turned off', async () => {
    const store = configureWrapStore({
      ...initialState,
      settings: {
        ...initialState.settings,
        statLogging: { name: 'statLogging', value: false },
      },
    });
    await store.dispatch(startupCleanup({ ignoreOpenTabs: false }));
    expect(store.getState().activityLog).toEqual([]);
  });
});
