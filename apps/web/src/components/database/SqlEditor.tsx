/** The SQL editor of a query tab: CodeMirror with the database's own completion. */
import { closeBrackets, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { MySQL, PostgreSQL, sql, SQLite } from "@codemirror/lang-sql";
import { bracketMatching } from "@codemirror/language";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import { Compartment, EditorState, Prec } from "@codemirror/state";
import { drawSelection, EditorView, highlightActiveLineGutter, keymap, lineNumbers, placeholder } from "@codemirror/view";
import { type Ref, useEffect, useImperativeHandle, useRef } from "react";

import type { ErrorRange } from "~/database/errorRange";
import type { SqlStatement } from "~/database/sqlStatements";
import type { DatabaseType } from "~/loop/databases";

import { modLabel } from "../workbench/shortcutLabel";
import { sqlCompletion, type SqlSource } from "./sqlEditorCompletion";
import { allStatements, markError, setSqlType, sqlStatements, statementsToRun } from "./sqlEditorStatements";
import { sqlEditorTheme } from "./sqlEditorTheme";

export interface SqlEditorHandle {
  /** The selected statements, or the one at the caret. */
  current: () => readonly SqlStatement[];
  all: () => readonly SqlStatement[];
  /** Adds SQL below what is there, with the caret on it. */
  append: (sql: string) => void;
  focus: () => void;
}

interface SqlEditorProps {
  readonly ref: Ref<SqlEditorHandle>;
  /** What the editor opens with; after that the text is its own. */
  readonly initialSql: string;
  readonly source: SqlSource;
  readonly error: ErrorRange | null;
  readonly onChange: (sql: string) => void;
  readonly onRun: () => void;
  readonly onRunAll: () => void;
}

type Handlers = Pick<SqlEditorProps, "onChange" | "onRun" | "onRunAll" | "source">;

const dialect = new Compartment();
const DIALECTS = { postgres: PostgreSQL, redshift: PostgreSQL, mysql: MySQL, sqlite: SQLite } as const satisfies Record<DatabaseType, unknown>;
const highlightFor = (type: DatabaseType) => sql({ dialect: DIALECTS[type] }).language;

const runKeys = (handlers: () => Handlers) =>
  // Before the default keymap, whose Mod-Enter opens a blank line.
  Prec.highest(
    keymap.of([
      { key: "Mod-Enter", run: () => (handlers().onRun(), true) },
      { key: "Mod-Shift-Enter", run: () => (handlers().onRunAll(), true) },
    ]),
  );

function extensions(handlers: () => Handlers) {
  return [
    runKeys(handlers),
    lineNumbers(),
    highlightActiveLineGutter(),
    history(),
    drawSelection(),
    bracketMatching(),
    closeBrackets(),
    highlightSelectionMatches(),
    EditorView.lineWrapping,
    placeholder(`Write SQL. ${modLabel("↵")} runs the statement at the caret.`),
    dialect.of(highlightFor(handlers().source.type)),
    sqlCompletion(() => handlers().source),
    sqlStatements,
    sqlEditorTheme,
    keymap.of([...closeBracketsKeymap, ...completionKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, indentWithTab]),
    EditorView.updateListener.of((update) => update.docChanged && handlers().onChange(update.state.doc.toString())),
  ];
}

function appendSql(view: EditorView, sql: string): void {
  const { doc } = view.state;
  const gap = doc.toString().trim() === "" ? "" : doc.toString().trimEnd().endsWith(";") ? "\n\n" : ";\n\n";
  const from = gap === "" ? 0 : doc.toString().trimEnd().length;
  view.dispatch({
    changes: { from, to: doc.length, insert: gap + sql },
    selection: { anchor: from + gap.length + sql.length },
    scrollIntoView: true,
  });
  view.focus();
}

export function SqlEditor(props: SqlEditorProps) {
  const { ref, initialSql, source, error } = props;
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  // The editor is made once; it reaches the current handlers through a ref.
  const handlers = useRef<Handlers>(props);
  const firstSql = useRef(initialSql);
  useEffect(() => {
    handlers.current = props;
  });

  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: firstSql.current,
        selection: { anchor: firstSql.current.length },
        extensions: extensions(() => handlers.current),
      }),
    });
    viewRef.current = view;
    view.focus();
    return () => {
      firstSql.current = view.state.doc.toString();
      view.destroy();
    };
  }, []);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: [dialect.reconfigure(highlightFor(source.type)), setSqlType.of(source.type)] });
  }, [source.type]);

  const [errorFrom, errorTo] = [error?.from, error?.to];
  useEffect(() => {
    const range = errorFrom === undefined || errorTo === undefined ? null : { from: errorFrom, to: errorTo };
    viewRef.current?.dispatch({ effects: markError.of(range) });
  }, [errorFrom, errorTo]);

  useImperativeHandle(ref, () => ({
    current: () => statementsToRun(viewRef.current!.state),
    all: () => allStatements(viewRef.current!.state),
    append: (sql) => appendSql(viewRef.current!, sql),
    focus: () => viewRef.current?.focus(),
  }), []);

  return <div ref={host} className="min-h-0 flex-1 overflow-hidden" />;
}
