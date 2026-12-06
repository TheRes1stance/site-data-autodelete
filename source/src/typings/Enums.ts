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

export const enum SiteDataType {
  /** HTTP cache. */
  CACHE = 'Cache',
  /** Cache API (CacheStorage), used by service workers and PWAs. */
  CACHESTORAGE = 'CacheStorage',
  /** Sandboxed file systems, including the Origin Private File System. */
  FILESYSTEMS = 'FileSystems',
  INDEXEDDB = 'IndexedDB',
  /** localStorage (Chrome also purges sessionStorage with it). */
  LOCALSTORAGE = 'LocalStorage',
  SERVICEWORKERS = 'ServiceWorkers',
}

export const enum SettingID {
  ACTIVE_MODE = 'activeMode',
  CLEAN_DELAY = 'delayBeforeClean',
  CLEAN_EXPIRED = 'cleanExpiredCookies',
  CLEAN_OPEN_TABS_STARTUP = 'cleanCookiesFromOpenTabsOnStartup',
  DEBUG_MODE = 'debugMode',
  KEEP_DEFAULT_ICON = 'keepDefaultIcon',
  NOTIFY_AUTO = 'showNotificationAfterCleanup',
  NOTIFY_MANUAL = 'manualNotifications',
  NOTIFY_DURATION = 'notificationOnScreen',
  NUM_COOKIES_ICON = 'showNumOfCookiesInIcon',
  /** Clean everything except the whitelist when the browser starts. */
  STARTUP_CLEANUP = 'startupCleanup',
  STAT_LOGGING = 'statLogging',
}

export const enum ListType {
  WHITE = 'WHITE',
  /** Greylist of Cookie AutoDelete; only read when migrating old data. */
  GREY = 'GREY',
}

/** What started a cleanup; shown in the cleanup log. */
export const enum CleanupTrigger {
  TabClose = 'tabClose',
  Startup = 'startup',
  Manual = 'manual',
  ManualExceptWhitelist = 'manualExceptWhitelist',
}

export const enum ReasonKeep {
  OpenTabs = 'reasonKeepOpenTab',
  MatchedExpression = 'reasonKeep',
}

export const enum ReasonClean {
  NoMatchedExpression = 'reasonCleanNoList',
  ExpiredCookie = 'reasonCleanCookieExpired',
  CADSiteDataCookie = 'reasonCADSiteDataCookie',
}

export const enum OpenTabStatus {
  TabsWasNotIgnored = 'reasonTabsWereNotIgnored',
  TabsWereIgnored = 'reasonTabsWereIgnored',
}
