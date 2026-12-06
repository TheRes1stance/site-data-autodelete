/**
 * Copyright (c) 2017-2022 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 */
import { connect } from 'react-redux';
import browser from 'webextension-polyfill';
import IconButton from '../../common_components/IconButton';
import { resetCookieDeletedCounter } from '../../../redux/CookieDeletedCounterSlices';
import type { Dispatch, State } from '../../../redux/Store';

interface StateProps {
  cookieDeletedCounterSession: number;
  cookieDeletedCounterTotal: number;
}

interface DispatchProps {
  onResetCounterButtonClick: () => void;
}

/** How many cookies have been deleted, with a button to reset the counters. */
const CleanupStats = ({
  cookieDeletedCounterSession,
  cookieDeletedCounterTotal,
  onResetCounterButtonClick,
}: StateProps & DispatchProps) => (
  <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
    <span>
      {browser.i18n.getMessage('cleanupStatsText', [
        cookieDeletedCounterSession.toString(),
        cookieDeletedCounterTotal.toString(),
      ])}
    </span>
    <IconButton
      iconName="undo"
      text={browser.i18n.getMessage('resetCookieCounterText')}
      title={browser.i18n.getMessage('resetCookieCounterText')}
      onClick={() => onResetCounterButtonClick()}
      className="btn-secondary btn-sm"
    />
  </div>
);

const mapStateToProps = (state: State): StateProps => ({
  cookieDeletedCounterSession: state.cookieDeletedCounterSession,
  cookieDeletedCounterTotal: state.cookieDeletedCounterTotal,
});

const mapDispatchToProps = (dispatch: Dispatch): DispatchProps => ({
  onResetCounterButtonClick() {
    dispatch(resetCookieDeletedCounter());
  },
});

export default connect(mapStateToProps, mapDispatchToProps)(CleanupStats);
