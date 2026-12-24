/** Runs a folder's or collection's requests in order, as a test of the whole. */
import { type Collection, isSocket, isSupported, type RequestNode, type RunProgress, type RunStatus } from "@oren/api-client";
import { CheckIcon, CircleDashedIcon, CircleSlashIcon, PlayIcon, SquareIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";

import { durationText, statusTone } from "~/api/format";
import { countRun, type Run, runs, startRun, stopRun } from "~/api/runs";
import { foldersAround, nodesUnder, requestsIn } from "~/api/tree";
import { cn } from "~/lib/utils";

import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { Centered } from "../workbench/Centered";
import { EnvironmentPicker } from "./EnvironmentPicker";
import { MethodTag } from "./ExplorerRowContent";
import { NumberInput } from "./NumberInput";
import { useApiPanel } from "./panelContext";
import type { FileTab } from "./useDocument";

const STATUS_ICONS: Readonly<Record<RunStatus, ReactNode>> = {
  pending: <CircleDashedIcon className="size-3.5 text-muted-foreground/50" />,
  running: <Spinner className="size-3.5" />,
  passed: <CheckIcon className="size-3.5 text-success" />,
  failed: <XIcon className="size-3.5 text-destructive" />,
  error: <TriangleAlertIcon className="size-3.5 text-destructive" />,
  skipped: <CircleSlashIcon className="size-3.5 text-muted-foreground" />,
};

/** What went wrong, one line each. */
function problemsOf(result: RunProgress["result"]): string[] {
  if (!result) return [];
  const { error, report } = result;
  return [...(error ? [error] : []), ...report.errors, ...report.tests.flatMap(({ name, passed, error: why }) => (passed ? [] : [why ? `${name}: ${why}` : name]))];
}

function RunRow({ request, place, chosen, progress, busy, onChoose, onOpen }: { request: RequestNode; place: string; chosen: boolean; progress: RunProgress | undefined; busy: boolean; onChoose: (chosen: boolean) => void; onOpen: () => void }) {
  const response = progress?.result?.response;
  const problems = problemsOf(progress?.result ?? null);
  return (
    <li className="border-border/50 border-b px-3 py-1.5 text-xs">
      <div className="flex items-center gap-2">
        <Checkbox aria-label={`Run ${request.name}`} checked={chosen} className="sm:size-3.5" disabled={busy} onCheckedChange={onChoose} />
        <MethodTag className="w-8" method={request.method} type={request.type} />
        <button className="min-w-0 cursor-pointer truncate text-left hover:underline" type="button" onClick={onOpen}>
          {request.name}
        </button>
        <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground/65">{place}</span>
        {response ? (
          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
            <span className={cn("font-medium", statusTone(response.status))}>{response.status}</span> · {durationText(response.durationMs)}
          </span>
        ) : null}
        <span className="flex size-4 shrink-0 items-center justify-center">{progress ? STATUS_ICONS[progress.status] : null}</span>
      </div>
      {problems.map((problem, index) => (
        <p key={index} className="mt-1 select-text whitespace-pre-wrap break-words pl-14 font-mono text-[11px] text-destructive">
          {problem}
        </p>
      ))}
    </li>
  );
}

function Summary({ run, total }: { run: Run | undefined; total: number }) {
  if (!run) return <span className="text-muted-foreground">{total} requests</span>;
  const { passed, failed, error, skipped } = countRun(run);
  return (
    <span className="flex gap-2 tabular-nums">
      <span className="text-success">{passed} passed</span>
      {failed + error > 0 ? <span className="text-destructive">{failed + error} failed</span> : null}
      {skipped > 0 ? <span className="text-muted-foreground">{skipped} skipped</span> : null}
    </span>
  );
}

export function RunnerTab({ tab, collection }: { tab: FileTab; collection: Collection }) {
  const { workspace } = useApiPanel();
  const run = runs.useTab(tab.id);
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [stopOnFailure, setStopOnFailure] = useState(false);
  const [delayMs, setDelayMs] = useState(0);
  const requests = useMemo(() => requestsIn(nodesUnder(collection, tab.path)).filter(({ type }) => isSupported(type) && !isSocket(type)), [collection, tab.path]);
  const paths = requests.map(({ path }) => path).filter((path) => !left.has(path));
  const running = run?.running ?? false;
  const choose = (path: string, chosen: boolean) => {
    const next = new Set(left);
    if (chosen) next.delete(path);
    else next.add(path);
    setLeft(next);
  };
  if (requests.length === 0) return <Centered>There are no requests to run here.</Centered>;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-border/60 border-b px-3 py-2 text-xs">
        {running ? (
          <Button size="sm" variant="outline" onClick={() => stopRun(tab.id)}>
            <SquareIcon className="size-3 fill-current" />
            Stop
          </Button>
        ) : (
          <Button disabled={paths.length === 0} size="sm" onClick={() => void startRun(tab.id, { root: collection.root, paths, stopOnFailure, delayMs })}>
            <PlayIcon className="size-3.5" />
            Run {paths.length}
          </Button>
        )}
        <Summary run={run} total={requests.length} />
        <span className="flex-1" />
        <label className="flex cursor-pointer items-center gap-1.5 text-muted-foreground">
          <Switch checked={stopOnFailure} disabled={running} onCheckedChange={setStopOnFailure} />
          Stop at the first failure
        </label>
        <NumberInput disabled={running} label="Wait between" max={60_000} min={0} unit="ms" value={delayMs} onChange={setDelayMs} />
        <EnvironmentPicker collection={collection} />
      </div>
      {run?.error ? <p className="shrink-0 border-border/50 border-b bg-destructive/8 px-3 py-2 text-destructive text-xs">{run.error}</p> : null}
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {requests.map((request) => (
          <RunRow
            key={request.path}
            busy={running}
            chosen={!left.has(request.path)}
            place={foldersAround(collection.nodes, request.path)
              .map(({ name }) => name)
              .join(" / ")}
            progress={run?.byPath[request.path]}
            request={request}
            onChoose={(chosen) => choose(request.path, chosen)}
            onOpen={() => workspace.open({ kind: "request", root: collection.root, path: request.path }, true)}
          />
        ))}
      </ul>
      <p className="shrink-0 border-border/60 border-t px-3 py-1.5 text-[11px] text-muted-foreground">Runs the saved files; changes you haven't saved aren't in it.</p>
    </div>
  );
}
