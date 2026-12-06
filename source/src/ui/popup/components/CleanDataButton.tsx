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
import {
  clearCookiesForThisDomain,
  clearLocalStorageForThisDomain,
  clearSiteDataForThisDomain,
} from '../../../services/CleanupService';
import { useUIDispatch } from '../../hooks';
import { animateFlash } from '../popupLib';
import { useCallback } from 'react';

interface OwnProps {
  btnColor?: string;
  /** Clean the cookies and all site data of the tab's site. */
  cleanSite?: boolean;
  hostname?: string;
  onClick?: () => Promise<boolean>;
  tab?: browser.Tabs.Tab;
  title?: string;
  text?: string;
}

const CleanDataButton: React.FunctionComponent<OwnProps> = (props) => {
  const {
    btnColor,
    cleanSite,
    hostname,
    onClick,
    tab,
    title,
    text,
    ...nativeProps
  } = props;

  const dispatch = useUIDispatch();

  const cleanSiteUI = useCallback(
    async (hostname: string, tab: browser.Tabs.Tab): Promise<boolean> => {
      const siteData = await dispatch(
        clearSiteDataForThisDomain({ hostname }),
      ).unwrap();
      const cookies = await dispatch(clearCookiesForThisDomain(tab)).unwrap();
      // Runs in the page, so it also clears sessionStorage.
      const localStorage = await dispatch(
        clearLocalStorageForThisDomain(tab),
      ).unwrap();
      return siteData || cookies || localStorage;
    },
    [dispatch],
  );

  return (
    <button
      aria-controls="cleanCollapse"
      aria-expanded="false"
      className={`btn ${btnColor || 'btn-secondary'} btn-sm`}
      data-target="#cleanCollapse"
      data-toggle="collapse"
      onClick={async () => {
        let result = true;
        if (onClick) {
          result = await onClick.apply(this);
        } else if (cleanSite && hostname && tab) {
          result = await cleanSiteUI(hostname, tab);
        }
        animateFlash(document.getElementById('cleanButtonContainer'), result);
      }}
      title={
        title ||
        (cleanSite &&
          hostname &&
          browser.i18n.getMessage('manualCleanSiteDataAllDomain', [
            hostname,
          ])) ||
        ''
      }
      type="button"
      {...nativeProps}
    >
      {text || browser.i18n.getMessage('manualCleanSiteDataAll')}
    </button>
  );
};

export default CleanDataButton;
