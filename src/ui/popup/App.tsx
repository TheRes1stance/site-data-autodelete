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
import { Component } from 'react';
import { connect } from 'react-redux';
import browser from 'webextension-polyfill';
import {
  CADCOOKIENAME,
  extractMainDomain,
  getAllCookiesForDomain,
  getHostname,
  getSetting,
  isAnIP,
  isChrome,
  localFileToRegex,
  parseCookieStoreId,
} from '../../services/Libs';
import { FilterOptions, ListType, SettingID } from '../../typings/Enums';
import ActivityTable from '../common_components/ActivityTable';
import IconButton from '../common_components/IconButton';
import CleanCollapseGroup from './components/CleanCollapseGroup';
import FilteredExpression from './components/FilteredExpression';
import { animateFlash } from './popupLib';
import { nextTheme, themeLabelKey } from '../theme';
import type { CleanupProperties } from '../../typings/Cleanup';
import type { Setting, Expression, CookieCountMsg } from '../../typings/Global';
import type { Dispatch, State } from '../../redux/Store';
import { updateSetting } from '../../redux/SettingsSlice';
import { addExpressionUI, cookieCleanupUI } from '../../redux/UIActions';

interface DispatchProps {
  onUpdateSetting: (newSetting: Setting) => void;
  onNewExpression: (payload: Expression) => void;
  onCookieCleanup: (payload: CleanupProperties) => void;
}

interface StateProps {
  contextualIdentities: boolean;
  state: State;
}

class InitialState {
  public cookieCount = 0;
  public tab: browser.Tabs.Tab | undefined = undefined;
  public storeId = 'default';
}

type PopupAppComponentProps = DispatchProps & StateProps;

class App extends Component<PopupAppComponentProps, InitialState> {
  public state = new InitialState();
  public port: browser.Runtime.Port | null = null;

  public async componentDidMount() {
    document.documentElement.style.fontSize = `${
      (this.props.state.settings[SettingID.SIZE_POPUP].value as number) || 16
    }px`;
    if (isChrome(this.props.state.cache)) {
      // Chrome requires min width otherwise the layout is messed up
      document.documentElement.style.minWidth = `${
        380 +
        (((this.props.state.settings[SettingID.SIZE_POPUP].value as number) ||
          16) -
          10) *
          30
      }px`;
    }
    const tabs = await browser.tabs.query({
      active: true,
      currentWindow: true,
    });

    // eslint-disable-next-line @eslint-react/no-set-state-in-component-did-mount
    this.setState({
      storeId: parseCookieStoreId(
        this.props.contextualIdentities,
        tabs[0].cookieStoreId,
      ),
      tab: tabs[0],
    });
  }

  public componentWillUnmount() {
    if (this.port) {
      this.port.disconnect();
      this.port = null;
    }
  }

  public async setPopupCookieCount() {
    const { state } = this.props;
    const { tab } = this.state;
    if (!tab || !tab.url) return;
    const cookies = await getAllCookiesForDomain(state, tab);

    this.setState({
      cookieCount: cookies
        ? cookies.length -
          cookies.filter((cookie) => cookie.name === CADCOOKIENAME).length
        : 0,
    });
  }

  public render() {
    const theme = this.props.state.settings[SettingID.UI_THEME]?.value;
    const themeIcon =
      theme === 'light'
        ? 'sun'
        : theme === 'dark'
          ? 'moon'
          : 'circle-half-stroke';
    const { tab, storeId } = this.state;
    if (!tab) {
      return 'Loading';
    }
    const {
      onNewExpression,
      onCookieCleanup,
      onUpdateSetting,
      contextualIdentities,
      state,
    } = this.props;
    const { cache, settings } = state;
    const hostname = getHostname(tab.url);
    const mainDomain = extractMainDomain(hostname);
    const addableHostnames = [
      hostname === mainDomain ? undefined : `*.${mainDomain}`,
      hostname,
    ].filter(Boolean) as string[];
    if (hostname !== '' && !isAnIP(tab.url) && !hostname.startsWith('file:')) {
      addableHostnames.push(`*.${hostname}`);
    }

    if (!this.port) {
      if (hostname) {
        this.port = browser.runtime.connect({
          name: `popupCAD_${hostname},${storeId.replace(',', '-')}`,
        });
        this.port.onMessage.addListener((m) => {
          const msg = m as CookieCountMsg;
          if (msg.cookieUpdated !== undefined && msg.cookieUpdated) {
            this.setPopupCookieCount();
          }
        });
        this.port.onDisconnect.addListener((p) => {
          if (p.error) {
            // eslint-disable-next-line no-console
            console.error(
              `Disconnected due to an error: ${browser.runtime.lastError}`,
            );
          }
          this.port = null;
        });
      }
    }

    return (
      <div
        id="cadPopup"
        className="overflow-auto"
        onClick={(e) => {
          const _t = e.target as HTMLElement;
          const _ccg = document.getElementById('cleanCollapse');
          if (!_ccg || !_ccg.classList.contains('show')) return;
          const _dt = _t.attributes.getNamedItem('data-target');
          if (!_dt || _dt.value !== '#cleanCollapse') {
            _ccg.classList.remove('show');
          }
        }}
      >
        <div className="cad-popup-header">
          <div>
            <span id="CADTitle" className="cad-popup-title">
              {browser.i18n.getMessage('extensionName')}
            </span>
            <span id="CADVersion" className="cad-popup-version">
              {browser.runtime.getManifest().version}
            </span>
          </div>
          <div className="d-flex gap-1">
            <IconButton
              iconName={themeIcon}
              className="btn-ghost btn-sm btn-icon"
              onClick={() =>
                onUpdateSetting({
                  name: SettingID.UI_THEME,
                  value: nextTheme(theme),
                })
              }
              title={`${browser.i18n.getMessage(
                'themeText',
              )}: ${browser.i18n.getMessage(themeLabelKey(theme))}`}
            />
            <IconButton
              iconName="cog"
              className="btn-ghost btn-sm btn-icon"
              onClick={() => {
                browser.runtime.openOptionsPage();
                window.close();
              }}
              title={browser.i18n.getMessage('preferencesText')}
            />
          </div>
        </div>
        <div className="cad-popup-toolbar">
          <div className="form-check form-switch m-0">
            <input
              className="form-check-input"
              type="checkbox"
              role="switch"
              id="cadAutoCleanSwitch"
              checked={settings[SettingID.ACTIVE_MODE].value === true}
              onChange={() =>
                onUpdateSetting({
                  ...settings[SettingID.ACTIVE_MODE],
                  value: !settings[SettingID.ACTIVE_MODE].value,
                })
              }
            />
            <label
              className="form-check-label"
              htmlFor="cadAutoCleanSwitch"
              title={
                settings[SettingID.ACTIVE_MODE].value
                  ? browser.i18n.getMessage('disableAutoDeleteText')
                  : browser.i18n.getMessage('enableAutoDeleteText')
              }
            >
              {browser.i18n.getMessage('popupAutoCleanText')}
            </label>
          </div>
          <div className="form-check form-switch m-0">
            <input
              className="form-check-input"
              type="checkbox"
              role="switch"
              id="cadNotifySwitch"
              checked={settings[SettingID.NOTIFY_AUTO].value === true}
              onChange={() =>
                onUpdateSetting({
                  ...settings[SettingID.NOTIFY_AUTO],
                  value: !settings[SettingID.NOTIFY_AUTO].value,
                })
              }
            />
            <label
              className="form-check-label"
              htmlFor="cadNotifySwitch"
              title={browser.i18n.getMessage('toggleNotificationText')}
            >
              {browser.i18n.getMessage('popupNotificationsText')}
            </label>
          </div>
          <div
            id="cleanButtonContainer"
            className="btn-group ms-auto"
            role="group"
            aria-label="Clean Actions Group"
          >
            <IconButton
              iconName="eraser"
              className="btn-secondary btn-sm"
              type="button"
              onClick={() => {
                onCookieCleanup({
                  greyCleanup: false,
                  ignoreOpenTabs: false,
                });
                animateFlash(
                  document.getElementById('cleanButtonContainer'),
                  true,
                );
              }}
              title={browser.i18n.getMessage('cookieCleanupText')}
              text={browser.i18n.getMessage('cleanText')}
            />

            <button
              type="button"
              data-bs-toggle="collapse"
              data-bs-target="#cleanCollapse"
              aria-expanded="false"
              aria-controls="cleanCollapse"
              className="btn btn-secondary btn-sm dropdown-toggle dropdown-toggle-split"
            >
              <span className="visually-hidden">
                {browser.i18n.getMessage('dropdownAdditionalCleaningOptions')}
              </span>
            </button>
          </div>
        </div>
        <CleanCollapseGroup hostname={hostname || ''} tab={tab} />

        <div className="cad-popup-body">
          <div className="cad-site">
            {tab.favIconUrl && !tab.favIconUrl.startsWith('chrome:') && (
              <img
                alt={'favIcon'}
                src={tab.favIconUrl}
                style={{ height: '18px', width: '18px' }}
              />
            )}
            <span className="cad-site-name flex-grow-1" title={hostname}>
              {`${hostname}${
                contextualIdentities && cache[storeId] !== undefined
                  ? ` (${cache[storeId]})`
                  : ''
              }`}
            </span>
            <span className="badge-soft">
              <span id="CADCookieText">
                {browser.i18n.getMessage('popupCookieCountText')}
              </span>
              :&nbsp;
              <span id="CADCookieCount">{this.state.cookieCount}</span>
            </span>
          </div>

          {addableHostnames.map((addableHostname) => (
            <div key={addableHostname} className="cad-add-row">
              <div title={addableHostname}>{addableHostname}</div>
              <div className="d-flex gap-1 flex-shrink-0" role="group">
                <IconButton
                  className="btn-secondary btn-sm"
                  onClick={() => {
                    onNewExpression({
                      expression: addableHostname.startsWith('file:')
                        ? addableHostname
                        : localFileToRegex(addableHostname),
                      listType: ListType.GREY,
                      storeId,
                    });
                  }}
                  iconName="plus"
                  title={browser.i18n.getMessage('toGreyListText')}
                  text={browser.i18n.getMessage('greyListWordText')}
                />

                <IconButton
                  className="btn-primary btn-sm"
                  onClick={() => {
                    onNewExpression({
                      expression: addableHostname.startsWith('file:')
                        ? addableHostname
                        : localFileToRegex(addableHostname),
                      listType: ListType.WHITE,
                      storeId,
                    });
                  }}
                  iconName="plus"
                  title={browser.i18n.getMessage('toWhiteListText')}
                  text={browser.i18n.getMessage('whiteListWordText')}
                />
              </div>
            </div>
          ))}

          <div className="row mt-3 mx-0">
            <FilteredExpression url={hostname} storeId={storeId} />
          </div>
          <div className="row mt-3 mx-0">
            <ActivityTable
              numberToShow={3}
              decisionFilter={FilterOptions.CLEAN}
            />
          </div>
        </div>
      </div>
    );
  }
}

const mapStateToProps = (state: State) => {
  return {
    contextualIdentities: getSetting(
      state,
      SettingID.CONTEXTUAL_IDENTITIES,
    ) as boolean,
    state,
  };
};

const mapDispatchToProps = (dispatch: Dispatch) => ({
  onUpdateSetting(newSetting: Setting) {
    dispatch(updateSetting(newSetting));
  },
  onNewExpression(payload: Expression) {
    dispatch(addExpressionUI(payload));
  },
  onCookieCleanup(payload: CleanupProperties) {
    dispatch(cookieCleanupUI(payload));
  },
});

export default connect(mapStateToProps, mapDispatchToProps)(App);
