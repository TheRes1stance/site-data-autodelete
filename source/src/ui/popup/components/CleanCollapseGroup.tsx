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
import { useCallback } from 'react';
import browser from 'webextension-polyfill';
import { cookieCleanupUI, startupCleanupUI } from '../../../redux/UIActions';
import type { CleanupProperties } from '../../../typings/Cleanup';
import { CleanupTrigger } from '../../../typings/Enums';
import { useUIDispatch } from '../../hooks';
import CleanDataButton from './CleanDataButton';

interface OwnProps {
  hostname: string;
  tab: browser.Tabs.Tab;
}

type CleanCollapseComponentProps = OwnProps;

const CleanCollapseGroup: React.FunctionComponent<
  CleanCollapseComponentProps
> = (props) => {
  const { hostname, tab } = props;

  const dispatch = useUIDispatch();

  const handleCookieCleanup = useCallback(
    (payload: CleanupProperties) => {
      dispatch(cookieCleanupUI(payload));
    },
    [dispatch],
  );

  return (
    <div className="collapse" id="cleanCollapse" role="group">
      <div className="btn-group-vertical">
        <CleanDataButton
          btnColor="btn-warning"
          onClick={async () => {
            handleCookieCleanup({
              ignoreOpenTabs: true,
              trigger: CleanupTrigger.Manual,
            });
            return true;
          }}
          title={browser.i18n.getMessage('cookieCleanupIgnoreOpenTabsText')}
          text={browser.i18n.getMessage('cleanIgnoringOpenTabsText')}
        />
        <CleanDataButton
          btnColor="btn-warning"
          onClick={async () => {
            dispatch(startupCleanupUI({ ignoreOpenTabs: false }));
            return true;
          }}
          title={browser.i18n.getMessage('cleanAllExceptWhitelistTitle')}
          text={browser.i18n.getMessage('cleanAllExceptWhitelistText')}
        />
        <div className="small text-danger-emphasis fw-medium pt-2 pb-1">
          {browser.i18n.getMessage('cleanupActionsBypass')}
        </div>
        <CleanDataButton cleanSite hostname={hostname} tab={tab} />
      </div>
    </div>
  );
};

export default CleanCollapseGroup;
