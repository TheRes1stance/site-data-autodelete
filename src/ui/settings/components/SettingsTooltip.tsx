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
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import * as React from 'react';
import browser from 'webextension-polyfill';

interface OwnProps {
  /** Locale key of the help text. */
  helpKey: string;
  /** Optional text shown before the icon; hovering it shows the help too. */
  label?: string;
}

/**
 * A "?" that shows a short explanation on hover or keyboard focus.
 */
const SettingsTooltip: React.FunctionComponent<OwnProps> = ({
  helpKey,
  label,
}) => {
  const id = React.useId();
  return (
    <span className="cad-help">
      <button
        type="button"
        className="cad-help-trigger"
        aria-describedby={id}
        aria-label={label ? undefined : '?'}
      >
        {label && <span className="cad-help-label">{label}</span>}
        <FontAwesomeIcon icon={['far', 'question-circle']} />
      </button>
      <span role="tooltip" id={id} className="cad-help-bubble">
        {browser.i18n.getMessage(helpKey)}
      </span>
    </span>
  );
};

export default SettingsTooltip;
