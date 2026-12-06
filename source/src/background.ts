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

import { configureWrapStore } from './redux/Store';
import AlarmEvents from './services/AlarmEvents';
import {
  checkIfProtected,
  setGlobalIcon,
} from './services/BrowserActionService';
import CookieEvents from './services/CookieEvents';
import {
  cadLog,
  extractMainDomain,
  getSetting,
  isCleaningEnabled,
  sleep,
  waitUntil,
} from './services/Libs';
import SettingService from './services/SettingService';
import StoreUser from './services/StoreUser';
import TabEvents from './services/TabEvents';
import { CleanupTrigger, SettingID } from './typings/Enums';

import {
  handleStartUp,
  startupCleanup,
  validateSettings,
} from './redux/BackgroundActions';
import { addCache } from './redux/CacheSlice';
import { migrateGreylist, migrateWhitelist } from './services/Migrations';

(async () => {
  // Delay saving to disk to queue up actions
  const SAVE_INTERVAL = 1000;

  let saveRunning = false;
  let saveRequested = false;

  const saveState = async () => {
    await browser.storage.local.set({
      state: JSON.stringify(store.getState()),
    });
  };

  const saveToStorage = async () => {
    saveRequested = true;

    if (saveRunning) return;
    saveRunning = true;

    return waitUntil(
      (async () => {
        while (saveRequested) {
          await sleep(SAVE_INTERVAL);

          saveRequested = false;
          await saveState();
        }
      })(),
    ).finally(() => {
      saveRunning = false;
    });
  };

  const mf = browser.runtime.getManifest();
  browser.action.setTitle({
    title: `${mf.name} ${mf.version} [STARTING UP...] (0)`,
  });
  const storage = await browser.storage.local.get();
  let stateFromStorage;
  try {
    if (storage.state) {
      stateFromStorage = JSON.parse(storage.state as string);
    } else {
      stateFromStorage = {};
    }
  } catch (err) {
    stateFromStorage = {};
  }
  const store = configureWrapStore(stateFromStorage);

  // Store platform in cache
  const platformInfo = await browser.runtime.getPlatformInfo();
  store.dispatch(addCache({ key: 'platformInfo', value: platformInfo }));

  // This is important to initialize the Store for all classes that extend from this
  StoreUser.init(store);

  SettingService.init();
  store.subscribe(SettingService.onSettingsChange);
  store.subscribe(saveToStorage);

  store.dispatch(validateSettings());

  await setGlobalIcon(isCleaningEnabled(store.getState()));

  checkIfProtected(store.getState());

  browser.action.setTitle({
    title: `${mf.name} ${mf.version} [READY] (0)`,
  });

  cadLog(
    {
      msg: `background.onInit has been executed`,
      type: 'info',
    },
    getSetting(store.getState(), SettingID.DEBUG_MODE) as boolean,
  );
})();

browser.runtime.onStartup.addListener(
  StoreUser.withStoreReady((store) => async () => {
    store.dispatch(handleStartUp());

    if (getSetting(store.getState(), SettingID.STARTUP_CLEANUP) === true) {
      cadLog(
        {
          msg: 'background.onStartup: cleaning everything except the whitelist.',
        },
        getSetting(store.getState(), SettingID.DEBUG_MODE) as boolean,
      );
      await store.dispatch(
        startupCleanup({
          ignoreOpenTabs: getSetting(
            store.getState(),
            SettingID.CLEAN_OPEN_TABS_STARTUP,
          ) as boolean,
          trigger: CleanupTrigger.Startup,
        }),
      );
    }

    await checkIfProtected(store.getState());
  }),
);

// Keeps a memory of all runtime ports for popups.  Should only be one but just in case.
const cookiePopupPorts: browser.Runtime.Port[] = [];
const cookiePopupHeartbeat: number[] = [];

async function onCookiePopupUpdates(changeInfo: {
  removed: boolean;
  cookie: browser.Cookies.Cookie;
  cause: browser.Cookies.OnChangedCause;
}) {
  const cDomain = extractMainDomain(changeInfo.cookie.domain);
  cookiePopupPorts.forEach((p) => {
    if (!p.name?.startsWith('popupCAD_')) return;
    const pn = p.name.slice(9).split(',');
    if (pn[0].endsWith(changeInfo.cookie.domain) || pn[0].endsWith(cDomain)) {
      p.postMessage({ cookieUpdated: true });
    }
  });
}

function handleConnect(p: browser.Runtime.Port) {
  if (!p.name?.startsWith('popupCAD_')) return;

  p.onMessage.addListener((m) => {
    cadLog(
      {
        msg: 'Received unexpected message from the popup',
        type: 'warn',
        x: JSON.stringify(m),
      },
      true,
    );
  });

  p.onDisconnect.addListener((dp: browser.Runtime.Port) => {
    if (!dp.name) return;

    const i: number = cookiePopupPorts.findIndex((pp: browser.Runtime.Port) => {
      if (!pp.name) return false;
      return pp.name === dp.name;
    });

    if (i !== -1) {
      clearInterval(cookiePopupHeartbeat[i]);

      cookiePopupPorts.splice(i, 1);
      cookiePopupHeartbeat.splice(i, 1);
    }

    if (cookiePopupPorts.length === 0) {
      browser.cookies.onChanged.removeListener(onCookiePopupUpdates);
    }
  });

  p.postMessage({ cookieUpdated: true });

  // Keep sending a ping every 10 seconds to keep the port alive.
  const timer = setInterval(() => {
    p.postMessage({
      status: 'ping',
    });
  }, 10000);

  cookiePopupPorts.push(p);
  // For testing purposes
  cookiePopupHeartbeat.push(timer as unknown as number);
}

browser.runtime.onConnect.addListener(handleConnect);

// Update Settings
browser.runtime.onInstalled.addListener(
  StoreUser.withStoreReady((store) => async (details) => {
    await checkIfProtected(store.getState());
    switch (details.reason) {
      case 'install':
        await browser.runtime.openOptionsPage();
        break;
      case 'update':
        // Validate Settings to get new settings (if any).
        store.dispatch(validateSettings());

        // Both migrations only change data in an older format, so they
        // are safe to run on every update.
        migrateGreylist(store);
        migrateWhitelist(store);

        break;
      default:
        break;
    }
  }),
);

browser.alarms.onAlarm.addListener(
  StoreUser.withStoreReady(() => async (alarm) => {
    switch (alarm.name) {
      case AlarmEvents.ALARMS_SCHEDULE_CLEANUP:
        AlarmEvents.handleAlarmEvent();
        break;
      default:
        break;
    }
  }),
);

browser.cookies.onChanged.addListener(onCookiePopupUpdates);

browser.tabs.onUpdated.addListener(
  StoreUser.withStoreReady(() => TabEvents.onTabUpdate),
);
browser.tabs.onRemoved.addListener(
  StoreUser.withStoreReady(() => TabEvents.cleanFromTabEvents),
);

// This should update the cookie badge count when cookies are changed.
browser.cookies.onChanged.addListener(
  StoreUser.withStoreReady(() => CookieEvents.onCookieChanged),
);
