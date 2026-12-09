// Maps raw Pyodide error messages to beginner-friendly hints shown in the
// cell output. The exception patterns stay English (they match CPython's own
// messages); the *hint* is resolved per locale by the caller, with the
// English map below as the fallback.

export type ErrorHintKey =
  | 'syntax'
  | 'concat'
  | 'name'
  | 'indent'
  | 'indent_block'
  | 'zero_division'
  | 'int_literal'
  | 'module'
  | 'eof'
  | 'file';

const ERROR_PATTERNS: Array<[string, ErrorHintKey]> = [
  ['SyntaxError: invalid syntax', 'syntax'],
  ['TypeError: can only concatenate', 'concat'],
  ['NameError: name', 'name'],
  ['IndentationError: unexpected indent', 'indent'],
  ['IndentationError: expected an indented block', 'indent_block'],
  ['ZeroDivisionError', 'zero_division'],
  ['ValueError: invalid literal for int()', 'int_literal'],
  ['ModuleNotFoundError', 'module'],
  // The cell's input fields were used up: the code asked input() for more
  // values than were supplied (typically a loop). Say what to do instead of
  // leaving the beginner with a bare traceback.
  ['EOFError', 'eof'],
  // Files are only preloaded when the page names them literally somewhere, so
  // a path built from a variable can 404 inside the virtual filesystem.
  ['FileNotFoundError', 'file'],
  ['No such file or directory', 'file'],
];

export const BEGINNER_ERRORS: Record<ErrorHintKey, string> = {
  syntax: "Python can't understand that line. Check for missing colons (:), unmatched parentheses, or quotes.",
  concat: "You're trying to add text and a number. Use str() to convert the number first.",
  name: "Python doesn't recognize that name. Did you spell it correctly? Names are case-sensitive.",
  indent: 'Python uses indentation. Check your spaces vs tabs — be consistent.',
  indent_block: 'After a colon (:), the next line must be indented.',
  zero_division: "You can't divide by zero. Check your denominator.",
  int_literal: "Can't convert that to a number. Make sure it's digits only.",
  module: "This package isn't available in the browser. Try importing built-in Python modules only.",
  eof: 'This cell ran out of input values. Add one more value to the fields above the output, then run it again.',
  file: "That file isn't loaded in this page. Check the spelling, and open it by its literal name once (e.g. open('data.csv')) so the page knows to load it.",
};

export function friendlyError(
  msg: string,
  hints?: Partial<Record<ErrorHintKey, string>>,
): string {
  for (const [pattern, key] of ERROR_PATTERNS) {
    if (msg.includes(pattern)) return hints?.[key] ?? BEGINNER_ERRORS[key];
  }
  return msg;
}

export interface ExplainContext {
  /** Every *other* runnable cell's source on the page. */
  otherCellSources?: string;
  /** The cell that failed, so the cell that loads the data is not nagged. */
  code: string;
  /** Localized suffix for the "load the dataset first" hint. */
  loadDatasetFirstHint: string;
  /** Locale-resolved beginner hints; omitted in tests and English contexts. */
  hints?: Partial<Record<ErrorHintKey, string>>;
}

export interface ExplainedError {
  /** What the engine raised, verbatim — shown first, because a lesson may be
   *  teaching that exact exception. */
  raw: string;
  /** The beginner-facing sentence, shown after it. */
  hint: string;
}

/**
 * Turns a raw Pyodide error into the two lines the output panel shows.
 *
 * Beyond the pattern map above there is one context-dependent case: a name
 * that should exist but hasn't been created yet usually means the page's
 * dataset-loading cell hasn't been run. That is only worth saying when the
 * missing name is literally assigned by another cell (`df = pd.read_csv(...)`)
 * and this cell does not load data itself.
 */
export function explainRunError(raw: string, ctx: ExplainContext): ExplainedError {
  let hint = friendlyError(raw, ctx.hints);
  const missing = raw.match(/NameError: name '([^']+)' is not defined/)?.[1];
  if (
    missing &&
    ctx.otherCellSources &&
    assignsFromDataLoad(missing, ctx.otherCellSources) &&
    !ctx.code.match(/pd\.read_csv\s*\(|open\s*\(\s*['"][^'"]+\.csv/)
  ) {
    hint += ` ${ctx.loadDatasetFirstHint}`;
  }
  return {raw, hint};
}

/** Does any other cell assign `name` from a CSV read? Matched by plain string
 *  work rather than by building a RegExp: the name comes from the exception
 *  text, so `NameError: name '[' is not defined` (a learner can raise that
 *  themselves) used to throw SyntaxError out of this function -- and because
 *  the throw escaped runCellCode's own catch, it rejected the run, which then
 *  killed the worker's drain loop and wedged every later cell. Escaping would
 *  fix that input; not interpolating user text into a pattern fixes the class. */
function assignsFromDataLoad(name: string, source: string): boolean {
  for (const line of source.split('\n')) {
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    if (line.slice(0, eq).trim() !== name) continue;
    const rhs = line.slice(eq + 1);
    if (/pd\.read_csv/.test(rhs)) return true;
    if (/open\s*\(\s*['"][^'"]+\.csv/.test(rhs)) return true;
  }
  return false;
}
