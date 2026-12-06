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
import { addExpressionUI, clearExpressionsUI } from '../../../redux/UIActions';
import {
  cadLog,
  getMatchedExpressions,
  getSetting,
  normalizeWhitelistEntry,
  validateExpressionDomain,
  WHITELIST_ID,
} from '../../../services/Libs';
import { ListType, SettingID } from '../../../typings/Enums';
import type {
  Expression,
  StoreIdToExpressionList,
} from '../../../typings/Global';
import ExpressionTable from '../../common_components/ExpressionTable';
import IconButton from '../../common_components/IconButton';
import { downloadObjectAsJSON } from '../../UILibs';
import SettingsTooltip from './SettingsTooltip';
import type { Dispatch, State } from '../../../redux/Store';

const styles = {
  buttonStyle: {
    height: 'max-content',
    padding: '0.75em',
    width: 'max-content',
  },
  tableContainer: {
    height: `calc(100vh - 210px)`,
    overflow: 'auto',
  },
};

interface OwnProps {
  style?: React.CSSProperties;
}

interface StateProps {
  debug: boolean;
  lists: StoreIdToExpressionList;
}

interface DispatchProps {
  onClearExpressions: (lists: StoreIdToExpressionList) => void;
  onNewExpression: (expression: Expression) => void;
}

type ExpressionProps = OwnProps & StateProps & DispatchProps;

class InitialState {
  public error = '';
  public expressionInput = '';
  public success = '';
}

/** Whitelist entries of an imported file: an exported list object, or an array. */
const entriesOfImport = (
  data: unknown,
): { entries: Expression[]; errors: string[] } => {
  const entries: Expression[] = [];
  const errors: string[] = [];
  const add = (item: unknown, where: string) => {
    if (typeof item === 'string') {
      entries.push({
        expression: item,
        listType: ListType.WHITE,
        storeId: WHITELIST_ID,
      });
    } else if (
      item &&
      typeof item === 'object' &&
      typeof (item as Expression).expression === 'string'
    ) {
      // There is no greylist any more; skip its entries.
      if ((item as Expression).listType === ListType.GREY) return;
      if ((item as Expression).expression.startsWith('_Default:')) return;
      entries.push({
        expression: (item as Expression).expression,
        listType: ListType.WHITE,
        storeId: WHITELIST_ID,
      });
    } else {
      errors.push(`- ${where}: ${JSON.stringify(item)}`);
    }
  };
  if (Array.isArray(data)) {
    data.forEach((item, i) => add(item, `#${i + 1}`));
  } else if (data && typeof data === 'object') {
    Object.entries(data).forEach(([list, items]) => {
      if (!Array.isArray(items)) {
        errors.push(
          `- ${browser.i18n.getMessage('importListNotArray', [list])}`,
        );
        return;
      }
      items.forEach((item, i) => add(item, `${list} #${i + 1}`));
    });
  }
  return { entries, errors };
};

class Expressions extends React.Component<ExpressionProps> {
  public state = new InitialState();

  // Import the expressions into the list
  public importExpressions(importFile: File) {
    const { onNewExpression } = this.props;
    // Do check for import first!
    if (importFile.type !== 'application/json') {
      this.setError(
        new Error(
          `${browser.i18n.getMessage('importFileTypeInvalid')}:  ${
            importFile.name
          } (${importFile.type})`,
        ),
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = (file) => {
      try {
        if (!file.target) {
          this.setError(
            new Error(
              browser.i18n.getMessage('importFileNotFound', [importFile.name]),
            ),
          );
          return;
        }
        // FileReader.result is always string as we used readAsText()
        const result = file.target.result as string;
        const { entries, errors: errExps } = entriesOfImport(
          JSON.parse(result),
        );
        let validExps = 0;
        entries.forEach((expression) => {
          this.parseRawExpression(expression).forEach((exp) => {
            const e = normalizeWhitelistEntry(exp);
            if (!e) return;
            const result = validateExpressionDomain(e).trim();
            if (result) {
              errExps.push(`- ${e} -> ${result}`);
            } else {
              validExps += 1;
              onNewExpression({ ...expression, expression: e });
            }
          });
        });
        this.setState({
          error:
            errExps.length > 0
              ? `${browser.i18n.getMessage(
                  'importInvalidExpressions',
                )}\n${errExps.join('\n')}`
              : '',
          success:
            validExps > 0
              ? `${browser.i18n.getMessage('importValidExpressions', [
                  validExps.toString(),
                  importFile.name,
                ])}`
              : '',
        });
      } catch (error) {
        if (error instanceof Error) {
          this.setState({
            error: `${importFile.name} - ${error.toString()}.`,
            success: '',
          });
        }
      }
    };

    reader.readAsText(importFile);
  }

  // Add the expression using the + button or the Enter key
  public addExpressionByInput(payload: Expression) {
    const { onNewExpression } = this.props;
    const exps = this.parseRawExpression(payload);
    const invalidInputs: string[] = [];
    const inputReasons: string[] = [];
    const validInputs: string[] = [];
    exps.forEach((exp) => {
      const expTrim = normalizeWhitelistEntry(exp);
      if (!expTrim) return;
      const result = validateExpressionDomain(expTrim).trim();
      if (result) {
        // invalid
        invalidInputs.push(exp.trim());
        inputReasons.push(`- ${exp.trim()} -> ${result}`);
      } else {
        // valid
        validInputs.push(expTrim);
        onNewExpression({
          ...payload,
          expression: expTrim,
        });
      }
    });
    this.setState({
      expressionInput: invalidInputs.join(', '),
      success:
        validInputs.length > 0
          ? `${browser.i18n.getMessage('inputAddSuccess', [
              validInputs.length.toString(),
              browser.i18n.getMessage('whiteListWordText'),
            ])}\n${validInputs.join(', ')}`
          : '',
      error:
        inputReasons.length > 0
          ? `${browser.i18n.getMessage(
              'invalidNewExpressions',
            )}\n${inputReasons.join('\n')}`
          : '',
    });
  }

  private parseRawExpression(exp: Expression): string[] {
    const exps = exp.expression.split(',');
    const expressions: string[] = [];
    let skipTimes = 0;
    exps.forEach((e, i, a) => {
      // Ignore if expression was a continuation of regex but had a comma
      if (skipTimes > 0) {
        skipTimes--;
        return;
      }
      // skipTimes should be 0 at this point
      let ee = e.trim();
      // Check for regex slash start
      if (ee.startsWith('/')) {
        // Continue to parse next set of comma-separated values until the next end slash
        while (!ee.endsWith('/')) {
          skipTimes++;
          if (i + skipTimes >= a.length) {
            // We have reached the end of the array and did not find an end slash.
            // We will import as combined.
            break;
          }
          ee += `,${a[i + skipTimes].trim()}`;
        }
      }
      // At this point it should be either a complete regex with start and end
      // slash, or a domain.
      expressions.push(ee);
    });
    return expressions;
  }

  public clearListsConfirmation(lists: StoreIdToExpressionList) {
    const { debug, onClearExpressions } = this.props;
    const expCount = (lists[WHITELIST_ID] ?? []).length;
    if (expCount === 0) {
      this.setState({
        error: browser.i18n.getMessage('removeAllExpressionsNoneFound'),
      });
    } else {
      const r = window.prompt(
        browser.i18n.getMessage('removeAllExpressionsConfirm', [
          expCount.toString(),
        ]),
      );
      cadLog(
        {
          msg: `Clear Expressions Prompt returned [ ${r} ]`,
          type: 'info',
        },
        debug,
      );
      if (r !== null && r === expCount.toString()) {
        onClearExpressions(this.props.lists);
        this.setState({
          success: browser.i18n.getMessage('removeAllExpressions'),
        });
      }
    }
  }

  public render() {
    const { style, lists } = this.props;
    const { error, success } = this.state;

    return (
      <div style={style}>
        <h1>{browser.i18n.getMessage('expressionListText')}</h1>
        <div className="row g-0">
          <input
            style={{
              display: 'inline',
              width: '100%',
            }}
            value={this.state.expressionInput}
            onChange={(e) =>
              this.setState({
                expressionInput: e.target.value,
              })
            }
            placeholder={browser.i18n.getMessage('domainPlaceholderText')}
            onKeyUp={(e) => {
              if (e.key.toLowerCase() === 'enter') {
                this.addExpressionByInput({
                  expression: this.state.expressionInput,
                  listType: ListType.WHITE,
                  storeId: WHITELIST_ID,
                });
              }
            }}
            type="url"
            id="formText"
            autoFocus={true}
            className="form-control"
            formNoValidate={true}
          />
        </div>
        <div className="row">
          <div className="col">
            <SettingsTooltip
              helpKey="helpExpressions"
              label={browser.i18n.getMessage('questionExpression')}
            />
          </div>
        </div>
        <div className="row g-0 py-2 justify-content-sm-center justify-content-md-between gy-2">
          <div
            className="col-sm col-md-auto d-flex justify-content-start gap-1 flex-wrap"
            style={{
              flex: '1 0 0%',
            }}
          >
            <IconButton
              className="btn btn-primary"
              iconName="download"
              role="button"
              onClick={() =>
                downloadObjectAsJSON(this.props.lists, 'Expressions')
              }
              title={browser.i18n.getMessage('exportTitleTimestamp')}
              text={browser.i18n.getMessage('exportURLSText')}
              styleReact={styles.buttonStyle}
            />
            <IconButton
              tag="input"
              className="btn btn-info"
              iconName="upload"
              type="file"
              accept="application/json"
              onChange={(e) => this.importExpressions(e.target.files![0])}
              text={browser.i18n.getMessage('importURLSText')}
              title={browser.i18n.getMessage('importURLSText')}
              styleReact={styles.buttonStyle}
            />

            <IconButton
              tag="button"
              className="btn btn-danger"
              iconName="trash"
              role="button"
              onClick={() => this.clearListsConfirmation(this.props.lists)}
              text={browser.i18n.getMessage('removeAllExpressions')}
              title={browser.i18n.getMessage('removeAllExpressions')}
              styleReact={styles.buttonStyle}
            />
          </div>
          <div className="col-sm col-md-auto d-flex justify-content-end gap-1">
            <IconButton
              className="btn btn-primary"
              onClick={() => {
                this.addExpressionByInput({
                  expression: this.state.expressionInput,
                  listType: ListType.WHITE,
                  storeId: WHITELIST_ID,
                });
              }}
              styleReact={styles.buttonStyle}
              iconName="plus"
              title={browser.i18n.getMessage('toWhiteListText')}
              text={browser.i18n.getMessage('whiteListWordText')}
            />
          </div>
        </div>

        {error !== '' ? (
          <div
            onClick={() => this.setState({ error: '' })}
            className="row g-0 alert alert-danger alertPreWrap"
          >
            {error}
          </div>
        ) : (
          ''
        )}
        {success !== '' ? (
          <div
            onClick={() => this.setState({ success: '' })}
            className="row g-0 alert alert-success alertPreWrap"
          >
            {success}
          </div>
        ) : (
          ''
        )}
        <div className="row g-0" style={styles.tableContainer}>
          <ExpressionTable
            expressionColumnTitle={browser.i18n.getMessage(
              'domainExpressionsText',
            )}
            expressions={getMatchedExpressions(
              lists,
              WHITELIST_ID,
              this.state.expressionInput,
              true,
            )}
            emptyElement={
              <span>
                {browser.i18n.getMessage(
                  this.state.expressionInput.trim().length === 0
                    ? 'noExpressionsText'
                    : 'noSearchExpressionsFound',
                )}
              </span>
            }
          />
        </div>
      </div>
    );
  }

  private setError(e: Error): void {
    this.setState({
      error: e.toString(),
      success: '',
    });
  }
}

const mapStateToProps = (state: State) => {
  const { lists } = state;
  return {
    debug: getSetting(state, SettingID.DEBUG_MODE) as boolean,
    lists,
  };
};

const mapDispatchToProps = (dispatch: Dispatch) => ({
  onClearExpressions(payload: StoreIdToExpressionList) {
    dispatch(clearExpressionsUI(payload));
  },
  onNewExpression(payload: Expression) {
    dispatch(addExpressionUI(payload));
  },
});

export default connect(mapStateToProps, mapDispatchToProps)(Expressions);
