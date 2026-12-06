import { useCallback, useState } from 'react';
import { shallowEqual } from 'react-redux';
import browser from 'webextension-polyfill';
import { removeActivity } from '../../redux/ActivityLogSlice';
import { selectSettingValues, selectSettings } from '../../redux/SettingsSlice';
import { cadLog, throwErrorNotification } from '../../services/Libs';
import type {
  ActivityLog,
  CookiePropertiesCleanup,
} from '../../typings/Cleanup';
import { CleanupTrigger, SettingID } from '../../typings/Enums';
import { useUIDispatch, useUISelector } from '../hooks';
import { describeWhitelistEntry } from '../UILibs';
import { summarizeLog } from './activitySummary';
import IconButton from './IconButton';

export interface ActivityItemProps {
  log: ActivityLog;
  /** Popup view: header and summary only. */
  compact?: boolean;
}

/** Rows shown before "Show all". */
const ROWS_COLLAPSED = 8;

const TRIGGER_TEXT: Record<CleanupTrigger, string> = {
  [CleanupTrigger.TabClose]: 'logTriggerTabClose',
  [CleanupTrigger.Startup]: 'logTriggerStartup',
  [CleanupTrigger.Manual]: 'logTriggerManual',
  [CleanupTrigger.ManualExceptWhitelist]: 'logTriggerManualExceptWhitelist',
};

const msg = (key: string, subs?: (string | number)[]) =>
  browser.i18n.getMessage(key, subs?.map(String));

/** Convert an Activity Log cookie back into Cookies API write details. */
export const cookieToSetDetails = (
  cookie: CookiePropertiesCleanup,
): browser.Cookies.SetDetailsType => {
  const {
    domain,
    expirationDate,
    hostOnly,
    httpOnly,
    name,
    partitionKey,
    preparedCookieDomain,
    sameSite,
    secure,
    storeId,
    value,
  } = cookie;

  // The browser already validated cookie prefixes when the cookie was read.
  // __Host- and host-only cookies must be restored without a domain attribute.
  return {
    domain: name.startsWith('__Host-') || hostOnly ? undefined : domain,
    expirationDate,
    httpOnly,
    name,
    ...(partitionKey && { partitionKey }),
    sameSite,
    secure,
    storeId,
    url: preparedCookieDomain,
    value,
  };
};

function ActivityItem({ log, compact = false }: ActivityItemProps) {
  const [expanded, setExpanded] = useState(false);
  const summary = summarizeLog(log);
  const siteDataCount = summary.sites.filter((s) => s.siteData).length;
  const dispatch = useUIDispatch();

  const settings = useUISelector((state) => {
    return selectSettingValues(
      selectSettings(state),
      SettingID.DEBUG_MODE,
      SettingID.NOTIFY_DURATION,
    );
  }, shallowEqual);

  const debug = settings.debugMode as boolean;

  const restoreCookies = useCallback(async () => {
    const cleanReasonObjsArrays = Object.values(log.storeIds);
    const promiseArr: Promise<browser.Cookies.Cookie>[] = [];

    cadLog(
      {
        msg: `ActivityTable.restoreCookies:  Restoring Cookies for triggered ActivityLog entry`,
        x: log,
      },
      debug,
    );

    for (const cleanReasonObjs of cleanReasonObjsArrays) {
      for (const obj of cleanReasonObjs) {
        // Cannot set cookies from file:// protocols
        if (obj.cookie.preparedCookieDomain.startsWith('file:')) {
          cadLog(
            {
              msg: 'Cookie appears to come from a local file.  Cannot be restored normally.',
              type: 'warn',
              x: obj.cookie,
            },
            debug,
          );
          continue;
        }
        // Silently ignore cookies with no domain
        if (obj.cookie.preparedCookieDomain.trim() === '') {
          cadLog(
            {
              msg: 'Cookie appears to have no domain.  Cannot restore.',
              type: 'warn',
              x: obj.cookie,
            },
            debug,
          );
          continue;
        }
        promiseArr.push(browser.cookies.set(cookieToSetDetails(obj.cookie)));
      }
    }

    let someCookiesRestoredFailed = false;

    // Use allSettled to process all regardless of rejection.
    await Promise.allSettled(promiseArr).then((results) => {
      const rejectedResults = results.filter(
        (result) => result.status === 'rejected',
      );
      someCookiesRestoredFailed = rejectedResults.length > 0;

      if (someCookiesRestoredFailed) {
        throwErrorNotification(
          new Error(
            'Error(s) occurred while trying to restore cookie(s). Please check the log for more details.',
          ),
          settings.notificationOnScreen as number,
        );
      }

      rejectedResults.forEach((result) => {
        cadLog(
          {
            msg: 'An Error occurred while trying to restore cookie(s).',
            type: 'error',
            x: result.reason,
          },
          debug,
        );
      });
    });

    // Restore didn't fail
    if (!someCookiesRestoredFailed) {
      dispatch(removeActivity(log));
    }
  }, [debug, dispatch, log, settings.notificationOnScreen]);

  const when = new Date(log.dateTime).toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const facts = [
    summary.cookieCount > 0 && msg('logCookies', [summary.cookieCount]),
    summary.sites.length > 0 && msg('logSites', [summary.sites.length]),
    summary.allExceptWhitelist
      ? msg('logSiteDataAllExceptWhitelist')
      : siteDataCount > 0 && msg('logSiteDataSites', [siteDataCount]),
  ].filter(Boolean) as string[];
  const rows =
    expanded || summary.sites.length <= ROWS_COLLAPSED + 1
      ? summary.sites
      : summary.sites.slice(0, ROWS_COLLAPSED);

  return (
    <div className="cad-log-entry">
      <div className="cad-log-head">
        <div className="cad-log-title">
          <span className="cad-log-trigger">
            {msg(log.trigger ? TRIGGER_TEXT[log.trigger] : 'logTriggerUnknown')}
          </span>
          <span className="cad-log-time">{when}</span>
        </div>
        {!compact && (
          <div className="d-flex gap-1 flex-shrink-0">
            {summary.cookieCount > 0 && (
              <IconButton
                className="btn-secondary btn-sm"
                iconName="undo"
                onClick={() => restoreCookies()}
                title={msg('restoreCookiesTitle')}
                text={msg('restoreCookiesText')}
              />
            )}
            <IconButton
              className="btn-ghost btn-sm btn-icon"
              iconName="trash"
              onClick={() => dispatch(removeActivity(log))}
              title={msg('removeActivityLogEntryText')}
            />
          </div>
        )}
      </div>
      <div className="cad-log-facts">{facts.join(' · ')}</div>
      {compact
        ? summary.sites.length > 0 && (
            <div
              className="cad-log-sites-inline"
              title={summary.sites.map((s) => s.site).join(', ')}
            >
              {summary.sites
                .slice(0, 4)
                .map((s) => describeWhitelistEntry(s.site))
                .join(', ')}
              {summary.sites.length > 4 ? ', …' : ''}
            </div>
          )
        : summary.sites.length > 0 && (
            <table className="table table-sm cad-log-table mb-0">
              <thead>
                <tr>
                  <th scope="col">{msg('logColumnSite')}</th>
                  <th scope="col">{msg('logColumnCookies')}</th>
                  <th scope="col" className="text-center">
                    {msg('logColumnSiteData')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.site}>
                    <td className="cad-log-site">
                      {describeWhitelistEntry(row.site)}
                    </td>
                    <td
                      className="cad-log-cookies"
                      title={row.cookies.join(', ')}
                    >
                      {row.cookies.length > 0 ? row.cookies.join(', ') : '—'}
                      {row.expired && (
                        <span className="badge-soft ms-2">
                          {msg('logExpired')}
                        </span>
                      )}
                    </td>
                    <td className="text-center">
                      {row.siteData || summary.allExceptWhitelist ? '✓' : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      {!compact && !expanded && summary.sites.length > rows.length && (
        <button
          type="button"
          className="btn btn-link btn-sm px-0"
          onClick={() => setExpanded(true)}
        >
          {msg('logShowAll', [summary.sites.length])}
        </button>
      )}
      {!compact && expanded && summary.sites.length > ROWS_COLLAPSED + 1 && (
        <button
          type="button"
          className="btn btn-link btn-sm px-0"
          onClick={() => setExpanded(false)}
        >
          {msg('logShowLess')}
        </button>
      )}
    </div>
  );
}

export default ActivityItem;
