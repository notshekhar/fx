/** `{{variables}}` in an editor: coloured by whether they are known, with their value on hover and a list while typing one. */
import { autocompletion, type Completion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { type KnownVariables, type Variable, VARIABLE, variableProblem } from "@oren/api-client";

import { mix } from "../../workbench/editorTheme";
import { hintsOnHover, MISSING_CLASS } from "./hints";

export const setVariables = StateEffect.define<KnownVariables>();

const variablesField = StateField.define<KnownVariables>({
  create: () => null,
  update: (value, transaction) => transaction.effects.reduce((current, effect) => (effect.is(setVariables) ? effect.value : current), value),
});

const KNOWN = Decoration.mark({ class: "cm-variable" });
const MISSING = Decoration.mark({ class: MISSING_CLASS });

function marksIn(view: EditorView): DecorationSet {
  const variables = view.state.field(variablesField);
  const marks = view.visibleRanges.flatMap(({ from, to }) =>
    [...view.state.sliceDoc(from, to).matchAll(VARIABLE)].map((match) => {
      const mark = variableProblem(match[1]!, variables) === null ? KNOWN : MISSING;
      return mark.range(from + match.index, from + match.index + match[0].length);
    }),
  );
  return Decoration.set(marks);
}

const marks = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = marksIn(view);
    }
    update(update: ViewUpdate) {
      const { state, startState } = update;
      if (update.docChanged || update.viewportChanged || state.field(variablesField) !== startState.field(variablesField)) this.decorations = marksIn(update.view);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

const HIDDEN = "••••••";
const MAX_SHOWN = 300;

const shownValue = ({ value, secret }: Variable) => (secret ? HIDDEN : value.length > MAX_SHOWN ? `${value.slice(0, MAX_SHOWN)}…` : value);

/** What a variable stands for, or why it stands for nothing; and where that comes from. */
function explain(name: string, variables: KnownVariables): [title: string, detail: string] {
  const [problem, variable] = [variableProblem(name, variables), variables?.get(name)];
  if (problem !== null) return [problem, variable?.source ?? "Set it in an environment, or in this request's or collection's variables"];
  return variable ? [shownValue(variable), variable.source] : [name, "From the .env file, or the environment oren runs in"];
}

const hover = hintsOnHover((view, position) => {
  const variables = view.state.field(variablesField);
  const line = view.state.doc.lineAt(position);
  const at = position - line.from;
  const match = [...line.text.matchAll(VARIABLE)].find(({ index, 0: whole }) => index <= at && at <= index + whole.length);
  if (!match || variables === null) return null;
  const from = line.from + match.index;
  const [title, detail] = explain(match[1]!, variables);
  return { from, to: from + match[0].length, title, detail };
});

function applyVariable(view: EditorView, completion: Completion, from: number, to: number): void {
  // Typing `{{` may have closed itself already.
  const closed = /^\s*\}\}/.exec(view.state.sliceDoc(to, to + 10))?.[0].length ?? 0;
  view.dispatch({
    changes: { from, to: to + closed, insert: `${completion.label}}}` },
    selection: { anchor: from + completion.label.length + 2 },
    userEvent: "input.complete",
  });
}

function complete(context: CompletionContext): CompletionResult | null {
  const typed = context.matchBefore(/\{\{\s*[^{}\s]*/);
  const variables = context.state.field(variablesField);
  if (!typed || !variables) return null;
  const options = [...variables.values()].map((variable) => ({ label: variable.name, detail: `${shownValue(variable).slice(0, 40)}  ${variable.source}`, apply: applyVariable }));
  return { from: typed.from + /^\{\{\s*/.exec(typed.text)![0].length, options, validFor: /^[^{}\s]*$/ };
}

const look = EditorView.theme({
  ".cm-variable, .cm-variable *": { color: "var(--chip-violet-foreground)" },
  ".cm-variable": { borderRadius: "3px", backgroundColor: mix("var(--chip-violet-foreground)", 12) },
});

export const variableMarks = [
  variablesField,
  marks,
  hover,
  autocompletion({ override: [complete], icons: false, activateOnTypingDelay: 60 }),
  look,
];
