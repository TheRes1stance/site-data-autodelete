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
import { connect } from 'react-redux';
import { cadLog, isFirefox } from '../../../services/Libs';
import IconButton from '../../common_components/IconButton';
import CleanupStats from './CleanupStats';
import { BrowserName, SettingID } from '../../../typings/Enums';
import type { CacheMap, MapToSettingObject } from '../../../typings/Global';
import browser from 'webextension-polyfill';
import type { State } from '../../../redux/Store';
import { browserDetect } from '../../../utils/BrowserDetect';

const styles = {
  buttonStyle: {
    height: 'max-content',
    padding: '0.75em',
    width: 'max-content',
  },
};
interface OwnProps {
  style?: React.CSSProperties;
}

interface StateProps {
  bName: BrowserName;
  cache: CacheMap;
  platformInfo: browser.Runtime.PlatformInfo;
  settings: MapToSettingObject;
}
enum platformOS {
  mac = 'Mac OS',
  win = 'Windows',
  android = 'Android',
  cros = 'Chrome OS',
  linux = 'Linux',
  openbsd = 'Open/FreeBSD',
}

const settingOrder = [
  SettingID.ACTIVE_MODE,
  SettingID.CLEAN_DELAY,
  SettingID.CLEAN_DISCARDED,
  SettingID.CLEAN_DOMAIN_CHANGE,
  SettingID.ENABLE_GREYLIST,
  SettingID.CLEAN_OPEN_TABS_STARTUP,
  SettingID.CLEAN_EXPIRED,
  SettingID.SITEDATA_EMPTY_ON_ENABLE,
  SettingID.CLEANUP_CACHE,
  SettingID.CLEANUP_CACHESTORAGE,
  SettingID.CLEANUP_FILESYSTEMS,
  SettingID.CLEANUP_INDEXEDDB,
  SettingID.CLEANUP_LOCALSTORAGE,
  SettingID.CLEANUP_PLUGINDATA,
  SettingID.CLEANUP_SERVICEWORKERS,
  SettingID.CONTEXTUAL_IDENTITIES,
  SettingID.CONTEXTUAL_IDENTITIES_AUTOREMOVE,
  SettingID.STAT_LOGGING,
  SettingID.NUM_COOKIES_ICON,
  SettingID.KEEP_DEFAULT_ICON,
  SettingID.NOTIFY_AUTO,
  SettingID.NOTIFY_MANUAL,
  SettingID.NOTIFY_DURATION,
  SettingID.SIZE_POPUP,
  SettingID.SIZE_SETTING,
  SettingID.UI_THEME,
  SettingID.CONTEXT_MENUS,
  SettingID.DEBUG_MODE,
];

type AboutProps = OwnProps & StateProps;

class About extends React.Component<AboutProps> {
  public render() {
    const { bName, cache, platformInfo, settings, style } = this.props;
    const settingSlim = settingOrder.map((s) => {
      const so = settings[s];
      return `- ${so.name}: ${so.value}`;
    });
    return (
      <div style={style}>
        <h1>{browser.i18n.getMessage('aboutText')}</h1>
        <p className="mb-3">
          {browser.i18n.getMessage('versionNumberText')}:{' '}
          <b>{browser.runtime.getManifest().version}</b>
        </p>
        <CleanupStats />
        <p className="text-body-secondary">
          {browser.i18n.getMessage('aboutCreditsText')}
        </p>
        <h3>{browser.i18n.getMessage('debugTitle')}</h3>
        <p>{browser.i18n.getMessage('copyDebugSystemText')}</p>
        <textarea
          id="debugInfo"
          rows={3}
          cols={40}
          readOnly={true}
          style={{ resize: 'none' }}
          value={`- OS: ${platformInfo.arch} ${
            platformOS[platformInfo.os]
          } (Please add OS version on paste)\n- Browser Info: ${bName} ${
            isFirefox(cache)
              ? `${cache.browserVersion} (${(cache.browserInfo as { buildID: string }).buildID})`
              : `(Please add version number on paste)`
          }\n- Site Data AutoDelete Version: ${
            browser.runtime.getManifest().version
          }\n- User Agent: ${navigator.userAgent}`}
        />
        <br />
        <IconButton
          className="btn btn-primary"
          role="button"
          onClick={() => {
            const textDebug = document.getElementById('debugInfo');
            const spanCopy = document.getElementById('copy-debugInfo');
            if (!textDebug || !spanCopy) {
              cadLog(
                {
                  type: 'error',
                  msg: 'Could not find either textarea or span for debugInfo',
                },
                true,
              );
              return;
            }
            if (!textDebug.textContent) {
              cadLog(
                {
                  type: 'error',
                  msg: 'Could not get textContent from textarea for debugInfo',
                },
                true,
              );
              return;
            }
            navigator.clipboard.writeText(textDebug.textContent).then(
              () => {
                spanCopy.classList.add('text-success');
                spanCopy.innerText = browser.i18n.getMessage('copySuccessText');
              },
              () => {
                spanCopy.classList.add('text-danger');
                spanCopy.innerText = browser.i18n.getMessage('copyFailedText');
              },
            );
            setTimeout(() => {
              spanCopy.innerText = '';
              spanCopy.classList.remove('text-danger', 'text-success');
            }, 5000);
          }}
          iconName="copy"
          title={browser.i18n.getMessage('copyToClipboardText')}
          text={browser.i18n.getMessage('copyToClipboardText')}
          styleReact={styles.buttonStyle}
        />
        <span id="copy-debugInfo">&nbsp;</span>
        <br />
        <br />
        <p>{browser.i18n.getMessage('copyDebugSettingText')}</p>
        <textarea
          id="debugSettings"
          rows={5}
          cols={40}
          readOnly={true}
          style={{ resize: 'none' }}
          value={`${settingSlim.join('\n')}`}
        />
        <br />
        <IconButton
          className="btn btn-primary"
          role="button"
          onClick={() => {
            const textDebug = document.getElementById('debugSettings');
            const spanCopy = document.getElementById('copy-debugSettings');
            if (!textDebug || !spanCopy) {
              cadLog(
                {
                  type: 'error',
                  msg: 'Could not find either textarea or span for debugSettings',
                },
                true,
              );
              return;
            }
            if (!textDebug.textContent) {
              cadLog(
                {
                  type: 'error',
                  msg: 'Could not get textContent from textarea for debugSettings',
                },
                true,
              );
              return;
            }
            navigator.clipboard.writeText(textDebug.textContent).then(
              () => {
                spanCopy.classList.add('text-success');
                spanCopy.innerText = browser.i18n.getMessage('copySuccessText');
              },
              () => {
                spanCopy.classList.add('text-danger');
                spanCopy.innerText = browser.i18n.getMessage('copyFailedText');
              },
            );
            setTimeout(() => {
              spanCopy.innerText = '';
              spanCopy.classList.remove('text-danger', 'text-success');
            }, 5000);
          }}
          iconName="copy"
          title={browser.i18n.getMessage('copyToClipboardText')}
          text={browser.i18n.getMessage('copyToClipboardText')}
          styleReact={styles.buttonStyle}
        />
        <span id="copy-debugSettings">&nbsp;</span>
        <br />
        <br />
      </div>
    );
  }
}

const mapStateToProps = (state: State) => {
  const { cache, settings } = state;
  return {
    bName: cache.browserDetect || browserDetect(),
    cache,
    platformInfo: cache.platformInfo as browser.Runtime.PlatformInfo,
    settings,
  };
};

export default connect(mapStateToProps)(About);
