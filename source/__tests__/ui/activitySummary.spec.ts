import type { ActivityLog, CleanReasonObject } from '../../src/typings/Cleanup';
import {
  CleanupTrigger,
  ReasonClean,
  SiteDataType,
} from '../../src/typings/Enums';
import { summarizeLog } from '../../src/ui/common_components/activitySummary';

const removed = (
  hostname: string,
  name: string,
  reason = ReasonClean.NoMatchedExpression,
) =>
  ({
    cleanCookie: true,
    cookie: { hostname, name },
    reason,
  }) as unknown as CleanReasonObject;

const log = (extra: Partial<ActivityLog>): ActivityLog => ({
  id: '1',
  dateTime: new Date(0).toString(),
  recentlyCleaned: 0,
  storeIds: {},
  siteDataCleaned: false,
  ...extra,
});

describe('summarizeLog()', () => {
  it('groups cookies and site data by site', () => {
    const summary = summarizeLog(
      log({
        trigger: CleanupTrigger.TabClose,
        storeIds: {
          '0': [
            removed('tracker.com', '_ga'),
            removed('tracker.com', '_gid'),
            removed('old.com', 'sid', ReasonClean.ExpiredCookie),
          ],
        },
        browsingDataCleanup: {
          [SiteDataType.CACHE]: ['.tracker.com', 'www.storage-only.com'],
          [SiteDataType.LOCALSTORAGE]: ['tracker.com'],
        },
      }),
    );
    expect(summary.cookieCount).toBe(3);
    expect(summary.allExceptWhitelist).toBe(false);
    expect(summary.sites).toEqual([
      { site: 'old.com', cookies: ['sid'], expired: true, siteData: false },
      {
        site: 'storage-only.com',
        cookies: [],
        expired: false,
        siteData: true,
      },
      {
        site: 'tracker.com',
        cookies: ['_ga', '_gid'],
        expired: false,
        siteData: true,
      },
    ]);
  });

  it('reads the "all sites except the whitelist" flag', () => {
    expect(
      summarizeLog(log({ siteDataAllExceptWhitelist: true }))
        .allExceptWhitelist,
    ).toBe(true);
  });

  it('understands entries of earlier builds', () => {
    const summary = summarizeLog(
      log({
        browsingDataCleanup: {
          [SiteDataType.CACHE]: ['all sites except the whitelist'],
        },
      }),
    );
    expect(summary.allExceptWhitelist).toBe(true);
    expect(summary.sites).toEqual([]);
  });
});
