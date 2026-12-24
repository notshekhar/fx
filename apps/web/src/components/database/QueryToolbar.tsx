/** A query tab's controls: run and stop, which database, how to commit, how many rows. */
import { CheckIcon, ChevronDownIcon, DatabaseIcon, HistoryIcon, PlayIcon, SquareIcon } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

import { changeRun, type QueryRun, ROW_LIMITS } from "~/database/queryRuns";
import type { DatabaseConnection } from "~/loop/databases";

import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useDatabasePanel } from "./panelContext";
import { duration } from "./resultText";
import { modLabel } from "../workbench/shortcutLabel";

function PickerButton({ label, children }: { label: string; children: ReactNode }) {
  return (
    <MenuTrigger aria-label={label} render={<Button className="min-w-0 text-muted-foreground hover:text-foreground" size="xs" title={label} variant="ghost" />}>
      {children}
      <ChevronDownIcon className="size-3 opacity-50" />
    </MenuTrigger>
  );
}

function ConnectionPicker({ connection, onPick }: { connection: DatabaseConnection; onPick: (connectionId: string) => void }) {
  const { connections } = useDatabasePanel();
  return (
    <Menu>
      <PickerButton label="Database this runs on">
        <DatabaseIcon />
        <span className="max-w-32 truncate @max-sm/toolbar:hidden">{connection.title}</span>
      </PickerButton>
      <MenuPopup align="start" className="min-w-48">
        {connections.map(({ id, title }) => (
          <MenuItem key={id} onClick={() => id !== connection.id && onPick(id)}>
            <span className="min-w-0 flex-1 truncate">{title}</span>
            {id === connection.id ? <CheckIcon /> : null}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

function CommitPicker({ tabId, run }: { tabId: string; run: QueryRun }) {
  return (
    <Menu>
      <PickerButton label="How changes are saved">
        {run.manualCommit ? "Manual" : "Auto"}
        <span className="@max-md/toolbar:hidden">commit</span>
      </PickerButton>
      <MenuPopup align="start" className="w-64">
        <MenuRadioGroup value={run.manualCommit ? "manual" : "auto"} onValueChange={(value) => changeRun(tabId, { manualCommit: value === "manual" })}>
          <MenuRadioItem closeOnClick value="auto">
            <span className="block">Auto</span>
            <span className="block text-muted-foreground text-xs">Every statement is saved as it runs.</span>
          </MenuRadioItem>
          <MenuRadioItem closeOnClick value="manual">
            <span className="block">Manual</span>
            <span className="block text-muted-foreground text-xs">Nothing is saved until you press Commit.</span>
          </MenuRadioItem>
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}

function LimitPicker({ tabId, run }: { tabId: string; run: QueryRun }) {
  return (
    <Menu>
      <PickerButton label="Most rows to bring">
        {run.maxRows.toLocaleString()}
        <span className="@max-md/toolbar:hidden">rows</span>
      </PickerButton>
      <MenuPopup align="start">
        <MenuRadioGroup value={run.maxRows} onValueChange={(maxRows) => changeRun(tabId, { maxRows: Number(maxRows) })}>
          {ROW_LIMITS.map((limit) => (
            <MenuRadioItem key={limit} closeOnClick value={limit}>
              {limit.toLocaleString()} rows
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}

/** Seconds since the run started, counting. */
function RunClock({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, []);
  const passed = now - startedAt;
  return passed > 500 ? <span className="shrink-0 text-muted-foreground text-xs tabular-nums">{duration(Math.floor(passed / 100) * 100)}</span> : null;
}

function TransactionButtons({ run, onEnd }: { run: QueryRun; onEnd: (how: "COMMIT" | "ROLLBACK") => void }) {
  if (run.transaction === "none") return null;
  const failed = run.transaction === "failed";
  return (
    <div className="flex shrink-0 items-center gap-1">
      <span className={`size-1.5 rounded-full ${failed ? "bg-destructive" : "bg-warning"}`} title={failed ? "The transaction failed: only Rollback is left" : "Not saved yet"} />
      <Button disabled={failed || run.running} size="xs" variant="outline" onClick={() => onEnd("COMMIT")}>
        Commit
      </Button>
      <Button disabled={run.running} size="xs" variant="ghost" onClick={() => onEnd("ROLLBACK")}>
        Rollback
      </Button>
    </div>
  );
}

export function QueryToolbar({
  tabId,
  run,
  connection,
  history,
  onRun,
  onStop,
  onPickConnection,
  onPickQuery,
  onEndTransaction,
}: {
  tabId: string;
  run: QueryRun;
  connection: DatabaseConnection;
  history: readonly string[];
  onRun: () => void;
  onStop: () => void;
  onPickConnection: (connectionId: string) => void;
  onPickQuery: (sql: string) => void;
  onEndTransaction: (how: "COMMIT" | "ROLLBACK") => void;
}) {
  return (
    <div className="@container/toolbar flex h-9 shrink-0 items-center gap-1 overflow-x-auto border-border/60 border-b px-2 [scrollbar-width:none]">
      {run.running ? (
        <Button size="xs" variant="outline" onClick={onStop}>
          <SquareIcon className="fill-current" />
          Stop
        </Button>
      ) : (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button size="xs" onClick={onRun}>
                <PlayIcon className="fill-current" />
                Run
              </Button>
            }
          />
          <TooltipPopup side="bottom">{modLabel("↵")} runs the statement at the caret or the selection, {modLabel("↵", true)} all of them</TooltipPopup>
        </Tooltip>
      )}
      <ConnectionPicker connection={connection} onPick={onPickConnection} />
      <CommitPicker run={run} tabId={tabId} />
      <LimitPicker run={run} tabId={tabId} />
      <HistoryMenu history={history} onPick={onPickQuery} />
      <span className="flex-1" />
      {run.running ? <RunClock startedAt={run.startedAt} /> : null}
      <TransactionButtons run={run} onEnd={onEndTransaction} />
    </div>
  );
}

const HISTORY_SHOWN = 30;

function HistoryMenu({ history, onPick }: { history: readonly string[]; onPick: (sql: string) => void }) {
  return (
    <Menu>
      <MenuTrigger
        aria-label="Queries run before"
        render={<Button className="shrink-0 text-muted-foreground hover:text-foreground" size="icon-xs" title="Queries run before" variant="ghost" />}
      >
        <HistoryIcon />
      </MenuTrigger>
      <MenuPopup align="start" className="w-96 max-w-[calc(100vw-2rem)]">
        {history.length === 0 ? <p className="px-2 py-1.5 text-muted-foreground text-xs">What you run on this database shows up here.</p> : null}
        {history.slice(0, HISTORY_SHOWN).map((sql) => (
          <MenuItem key={sql} onClick={() => onPick(sql)}>
            <span className="line-clamp-2 min-w-0 whitespace-pre-wrap break-words font-mono text-[11.5px] leading-[1.5]">{sql.replace(/\s+/g, " ").slice(0, 200)}</span>
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}
