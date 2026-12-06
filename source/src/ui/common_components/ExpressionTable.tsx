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
import React, { Component } from 'react';
import { connect } from 'react-redux';
import browser from 'webextension-polyfill';
import {
  normalizeWhitelistEntry,
  validateExpressionDomain,
} from '../../services/Libs';
import type { Expression } from '../../typings/Global';
import IconButton from './IconButton';
import { describeWhitelistEntry } from '../UILibs';
import type { Dispatch } from '../../redux/Store';
import { removeExpressionUI, updateExpressionUI } from '../../redux/UIActions';

class EmptyState {
  public expressionInput = '';
  public editMode = false;
  public id: string | undefined = '';
  public invalid = '';
}

interface OwnProps {
  expressions: ReadonlyArray<Expression>;
  expressionColumnTitle: string;
  emptyElement: React.JSX.Element;
}

interface DispatchProps {
  onRemoveExpression: (payload: Expression) => void;
  onUpdateExpression: (payload: Expression) => void;
}

type ExpressionTableProps = DispatchProps & OwnProps;

class ExpressionTable extends Component<ExpressionTableProps, EmptyState> {
  private editInput: HTMLInputElement | undefined | null;
  constructor(props: ExpressionTableProps) {
    super(props);
    this.state = new EmptyState();
  }

  public startEditing(expression: Expression) {
    this.setState({
      editMode: true,
      expressionInput: expression.expression,
      id: expression.id,
      invalid: '',
    });
  }

  public componentDidUpdate() {
    if (
      this.editInput &&
      this.state.editMode &&
      document.activeElement !== document.getElementById('formText')
    ) {
      this.editInput.focus();
    }
  }

  public moveCaretToEnd(e: any) {
    const tempValue = e.target.value;
    e.target.value = '';
    e.target.value = tempValue;
  }

  public clearEdit() {
    if (this.editInput) {
      if (this.editInput.parentElement) {
        this.editInput.parentElement.classList.remove('was-validated');
      }
      this.editInput.setCustomValidity('');
      this.editInput.checkValidity();
      this.editInput = undefined;
    }
    this.setState(new EmptyState());
  }

  public commitEdit() {
    if (!this.validateEdit()) return;
    const original = (this.props.expressions || []).find(
      (expression) => expression.id === this.state.id,
    );
    if (original) {
      this.props.onUpdateExpression({
        ...original,
        expression: this.state.expressionInput,
      });
    }
    this.setState(new EmptyState());
    this.editInput = undefined;
  }

  public validateEdit(): boolean {
    if (!this.state.editMode || !this.editInput || !this.state.id) return false;
    const result = validateExpressionDomain(
      normalizeWhitelistEntry(this.state.expressionInput),
    ).trim();
    if (result) {
      // validation failed.
      return this.setInvalid(result);
    }
    // Past this point, presume valid expression entry.
    this.editInput.setCustomValidity('');
    if (this.editInput.parentElement) {
      this.editInput.parentElement.classList.remove('was-validated');
    }
    this.editInput.checkValidity();
    return true;
  }

  public render() {
    const { onRemoveExpression, expressionColumnTitle, emptyElement } =
      this.props;
    const { editMode, id, expressionInput, invalid } = this.state;
    const expressions =
      this.props.expressions === undefined ? [] : this.props.expressions;

    if (expressions.length === 0) {
      return emptyElement;
    }

    return (
      <table
        className="table table-striped table-hover table-bordered col"
        style={{ height: 'fit-content' }}
      >
        <thead>
          <tr>
            <th scope="col" className="cad-col-actions" />
            <th scope="col">{expressionColumnTitle}</th>
          </tr>
        </thead>
        <tbody className="expressionTable">
          {expressions.map((expression) => (
            <tr key={expression.expression}>
              <td className="text-center align-middle">
                <IconButton
                  title={browser.i18n.getMessage('removeExpressionText')}
                  className="btn-outline-danger"
                  iconName="trash"
                  onClick={() => {
                    onRemoveExpression(expression);
                  }}
                />
              </td>
              {editMode && id === expression.id ? (
                <td className="editableExpression align-middle">
                  <div className="d-flex gap-1 align-items-start">
                    <div className="flex-grow-1">
                      <input
                        ref={(c) => {
                          this.editInput = c;
                        }}
                        className="form-control form-control-sm m-0"
                        value={expressionInput}
                        onFocus={this.moveCaretToEnd}
                        onChange={(e) =>
                          this.setState({
                            expressionInput: e.target.value,
                          })
                        }
                        onKeyUp={(e) => {
                          if (e.key.toLowerCase().includes('enter')) {
                            this.commitEdit();
                          } else if (e.key.toLowerCase().includes('escape')) {
                            this.clearEdit();
                          }
                        }}
                        type="url"
                        autoFocus={true}
                        formNoValidate={true}
                      />
                      <div className="invalid-feedback">{invalid}</div>
                    </div>
                    <IconButton
                      title={browser.i18n.getMessage('saveExpressionText')}
                      className="btn-outline-success btn-sm"
                      iconName="save"
                      onClick={() => {
                        this.commitEdit();
                      }}
                    />
                    <IconButton
                      title={browser.i18n.getMessage('stopEditingText')}
                      className="btn-outline-danger btn-sm"
                      iconName="ban"
                      onClick={() => {
                        this.clearEdit();
                      }}
                    />
                  </div>
                </td>
              ) : (
                <td className="align-middle">
                  <div className="d-flex gap-2 align-items-center">
                    <div
                      className="cad-expression flex-grow-1"
                      title={expression.expression}
                    >
                      {describeWhitelistEntry(expression.expression)}
                    </div>
                    <IconButton
                      title={browser.i18n.getMessage('editExpressionText')}
                      iconName="pen"
                      className="btn-ghost btn-sm btn-icon showOnRowHover"
                      onClick={() => {
                        this.startEditing(expression);
                      }}
                    />
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  private setInvalid(s: string): boolean {
    if (!this.editInput) return false;
    this.setState({
      invalid: s,
    });
    this.editInput.setCustomValidity(s);
    if (this.editInput.parentElement) {
      this.editInput.parentElement.classList.add('was-validated');
    }
    this.editInput.checkValidity();
    // should always return false since we set error above.
    return false;
  }
}

const mapDispatchToProps = (dispatch: Dispatch) => ({
  onRemoveExpression(payload: Expression) {
    dispatch(removeExpressionUI(payload));
  },
  onUpdateExpression(payload: Expression) {
    dispatch(updateExpressionUI(payload));
  },
});
export default connect(null, mapDispatchToProps)(ExpressionTable);
