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
import browser from 'webextension-polyfill';
import { clearActivities } from '../../../redux/ActivityLogSlice';
import type { Dispatch } from '../../../redux/Store';
import ActivityTable from '../../common_components/ActivityTable';
import IconButton from '../../common_components/IconButton';

interface OwnProps {
  style?: React.CSSProperties;
}

interface DispatchProps {
  onClearActivityLogClick: () => void;
}

type ActivityLogProps = OwnProps & DispatchProps;

const ActivityLog: React.FunctionComponent<ActivityLogProps> = ({
  style,
  onClearActivityLogClick,
}) => (
  <div style={style}>
    <h1>{browser.i18n.getMessage('cleanupLogText')}</h1>
    <div className="d-flex justify-content-between align-items-center gap-3 mb-3">
      <p className="text-body-secondary mb-0">
        {browser.i18n.getMessage('cleanupLogIntro')}
      </p>
      <IconButton
        iconName="trash"
        text={browser.i18n.getMessage('clearLogsText')}
        onClick={() => onClearActivityLogClick()}
        className="btn-secondary flex-shrink-0"
      />
    </div>
    <ActivityTable />
  </div>
);

const mapDispatchToProps = (dispatch: Dispatch) => ({
  onClearActivityLogClick() {
    dispatch(clearActivities());
  },
});

export default connect(null, mapDispatchToProps)(ActivityLog);
