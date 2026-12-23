/** The statements in the editor: which one the caret is in, and where the last run went wrong. */
import { type EditorState, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";

import { splitStatements, type SqlStatement, statementAt } from "~/database/sqlStatements";
import type { DatabaseType } from "~/loop/databases";

const statementLine = Decoration.line({ class: "cm-statement" });
const errorMark = Decoration.mark({ class: "cm-sqlError" });

export const setSqlType = StateEffect.define<DatabaseType>();
export const markError = StateEffect.define<{ readonly from: number; readonly to: number } | null>();

interface Script {
  readonly type: DatabaseType;
  readonly statements: readonly SqlStatement[];
}

const read = (state: EditorState, type: DatabaseType): Script => ({ type, statements: splitStatements(state.doc.toString(), type) });

const script = StateField.define<Script>({
  create: (state) => read(state, "postgres"),
  update(value, transaction) {
    const type = transaction.effects.find((effect) => effect.is(setSqlType))?.value as DatabaseType | undefined;
    return transaction.docChanged || type ? read(transaction.state, type ?? value.type) : value;
  },
});

/** Marks the caret's statement when there is more than one to choose from. */
const currentStatement = EditorView.decorations.compute([script, "selection"], (state) => {
  const { statements } = state.field(script);
  const { head, empty } = state.selection.main;
  const current = statements.length > 1 && empty ? statementAt(statements, head) : null;
  if (!current) return Decoration.none;
  const lines: ReturnType<typeof statementLine.range>[] = [];
  const last = state.doc.lineAt(current.to).number;
  for (let line = state.doc.lineAt(current.from).number; line <= last; line += 1) lines.push(statementLine.range(state.doc.line(line).from));
  return Decoration.set(lines);
});

const errors = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(markError)) return effect.value ? Decoration.set([errorMark.range(effect.value.from, effect.value.to)]) : Decoration.none;
    }
    return transaction.docChanged ? Decoration.none : value;
  },
  provide: (field) => EditorView.decorations.from(field),
});

export const sqlStatements = [script, currentStatement, errors];

/** What ⌘↵ runs: the statements selected, or the one the caret is in. */
export function statementsToRun(state: EditorState): SqlStatement[] {
  const { type, statements } = state.field(script);
  const { from, to, empty, head } = state.selection.main;
  if (empty) {
    const current = statementAt(statements, head);
    return current ? [current] : [];
  }
  return splitStatements(state.sliceDoc(from, to), type).map((statement) => ({
    text: statement.text,
    from: statement.from + from,
    to: statement.to + from,
    end: statement.end + from,
  }));
}

export function allStatements(state: EditorState): readonly SqlStatement[] {
  return state.field(script).statements;
}
