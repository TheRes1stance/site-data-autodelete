import type { ActivityLog } from '../../typings/Cleanup';
import { ReasonClean } from '../../typings/Enums';

/** One site of a cleanup log entry. */
export interface LoggedSite {
  site: string;
  /** Names of the removed cookies. */
  cookies: string[];
  /** Some of the cookies were removed because they had expired. */
  expired: boolean;
  /** The site's other data (storage, cache, service workers) was removed. */
  siteData: boolean;
}

export interface LogSummary {
  sites: LoggedSite[];
  cookieCount: number;
  /** The site data of all sites except the whitelist was removed. */
  allExceptWhitelist: boolean;
}

const siteKey = (host: string) =>
  host.replace(/^[.]+|[.]+$/g, '').replace(/^www[0-9a-z]?\./i, '');

/** Groups a cleanup log entry by site. */
export const summarizeLog = (log: ActivityLog): LogSummary => {
  const sites = new Map<string, LoggedSite>();
  const get = (host: string) => {
    const key = siteKey(host);
    let row = sites.get(key);
    if (!row) {
      row = { site: key, cookies: [], expired: false, siteData: false };
      sites.set(key, row);
    }
    return row;
  };
  let cookieCount = 0;
  Object.values(log.storeIds).forEach((objs) =>
    objs.forEach((obj) => {
      const row = get(obj.cookie.hostname);
      row.cookies.push(obj.cookie.name);
      if (obj.reason === ReasonClean.ExpiredCookie) row.expired = true;
      cookieCount += 1;
    }),
  );
  let allExceptWhitelist = log.siteDataAllExceptWhitelist === true;
  Object.values(log.browsingDataCleanup ?? {}).forEach((domains) =>
    (domains ?? []).forEach((domain) => {
      // Earlier builds logged "all sites except the whitelist" as text.
      if (/\s/.test(domain)) {
        allExceptWhitelist = true;
        return;
      }
      if (siteKey(domain) !== '') get(domain).siteData = true;
    }),
  );
  return {
    sites: [...sites.values()]
      .filter((row) => row.site !== '')
      .sort((a, b) => a.site.localeCompare(b.site)),
    cookieCount,
    allExceptWhitelist,
  };
};
