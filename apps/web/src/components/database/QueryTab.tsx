/** One query tab: the editor over what its last run answered. */
import { useMemo, useRef } from "react";

import { databaseApi } from "~/database/api";
import { errorText } from "~/lib/errorText";
import { errorRange } from "~/database/errorRange";
import { endTransaction, forgetRun, type QueryRun, runStatements, useQueryRun } from "~/database/queryRuns";
import { ensureSchema, useSchema } from "~/database/schemaStore";
import { riskOf, type SqlStatement } from "~/database/sqlStatements";
import { type QueryTab as QueryTabData, useDatabaseWorkspace } from "~/database/workspaceStore";
import type { DatabaseConnection } from "~/loop/databases";

import { reportSettingsError } from "../settings/settingsErrors";
import { useDatabasePanel } from "./panelContext";
import { QueryResults } from "./QueryResults";
import { QueryToolbar } from "./QueryToolbar";
import { SplitPane } from "../workbench/SplitPane";
import { SqlEditor, type SqlEditorHandle } from "./SqlEditor";

const NO_HISTORY: readonly string[] = [];

/** Where in the script the last run was refused. */
function failureIn(sql: string, { results, statements, running }: QueryRun) {
  const failed = results.find((result) => result.kind === "error");
  const statement = failed ? statements[failed.statement] : undefined;
  return failed && statement && !running ? errorRange(sql, statement, failed) : null;
}

export function QueryTab({ tab, connection }: { tab: QueryTabData; connection: DatabaseConnection }) {
  const { ask } = useDatabasePanel();
  const { updateQuery } = useDatabaseWorkspace.getState();
  const history = useDatabaseWorkspace((state) => state.history[connection.id] ?? NO_HISTORY);
  const run = useQueryRun(tab.id);
  const { schema } = useSchema(connection.id);
  const editor = useRef<SqlEditorHandle>(null);
  const { type } = connection;
  const session = { sessionId: tab.id, connectionId: connection.id };
  const source = useMemo(() => ({ type, schema }), [type, schema]);

  const runAfterAsking = (statements: readonly SqlStatement[]) => {
    const risky = statements.find(({ text }) => riskOf(text, type) !== null);
    const start = () => void runStatements(session, type, statements).then(() => editor.current?.focus());
    if (!risky) return start();
    ask({ title: `Run this on ${connection.title}?`, body: riskOf(risky.text, type)!, code: risky.text.slice(0, 2000), action: "Run it", onConfirm: start });
  };
  const runCurrent = () => runAfterAsking(editor.current?.current() ?? []);

  const moveTo = (connectionId: string) => {
    const move = () => {
      forgetRun(tab.id);
      updateQuery(tab.id, { connectionId });
      ensureSchema(connectionId);
    };
    if (run.transaction === "none") return move();
    ask({ title: "Leave this database?", body: `The open transaction on ${connection.title} is rolled back.`, action: "Roll back and switch", onConfirm: move });
  };
  const stop = () => void databaseApi.cancel(tab.id).catch((cause) => reportSettingsError("Couldn't stop the query", cause));
  const end = (how: "COMMIT" | "ROLLBACK") =>
    void endTransaction(session, how).catch((cause) => reportSettingsError(how === "COMMIT" ? "Couldn't commit" : "Couldn't roll back", errorText(cause)));

  const hasRun = run.running || run.results.length > 0 || run.failure !== null;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <QueryToolbar
        connection={connection}
        history={history}
        run={run}
        tabId={tab.id}
        onEndTransaction={end}
        onPickConnection={moveTo}
        onPickQuery={(sql) => editor.current?.append(sql)}
        onRun={runCurrent}
        onStop={stop}
      />
      <SplitPane
        bottom={hasRun ? <QueryResults run={run} tabId={tab.id} type={type} /> : null}
        top={
          <SqlEditor
            ref={editor}
            error={failureIn(tab.sql, run)}
            initialSql={tab.sql}
            source={source}
            onChange={(sql) => updateQuery(tab.id, { sql })}
            onRun={runCurrent}
            onRunAll={() => runAfterAsking(editor.current?.all() ?? [])}
          />
        }
        topShare={0.4}
      />
    </div>
  );
}
