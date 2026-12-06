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
import * as React from 'react';
import browser from 'webextension-polyfill';
import { useUISelector } from '../hooks';

import { selectActivityLog } from '../../redux/ActivityLogSlice';
import ActivityItem from './ActivityItem';

interface OwnProps {
  /** Show only the latest entries, in the popup's compact form. */
  numberToShow?: number;
}

const AlertNoLogsAvailable = () => (
  <div className="alert alert-primary col mb-0" role="alert">
    <i>
      {browser.i18n.getMessage('noCleanupLogText')}
      <br /> {browser.i18n.getMessage('noPrivateLogging')}
    </i>
  </div>
);

const ActivityTable: React.FunctionComponent<OwnProps> = ({ numberToShow }) => {
  const activityLog = useUISelector(selectActivityLog);

  if (activityLog.length === 0) {
    return <AlertNoLogsAvailable />;
  }

  return (
    <div className="d-flex flex-column gap-2 col px-0">
      {activityLog.slice(0, numberToShow ?? activityLog.length).map((log) => (
        <ActivityItem
          key={log.id}
          log={log}
          compact={numberToShow !== undefined}
        />
      ))}
    </div>
  );
};

export default ActivityTable;
