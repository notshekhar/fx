/** A collection's mock server: starting it, how it behaves, and what called it. */
import type { Collection, MockClient, MockLogEntry, MockSettings, MockSource, MockState } from "@oren/api-client";
import { BrushCleaningIcon, CopyIcon, PlayIcon, SquareIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { mockApi, onApiNews } from "~/api/client";
import { clockText, statusTone } from "~/api/format";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";
import { useMachineRead } from "~/loop/machineReads";

import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Switch } from "../ui/switch";
import { Centered } from "../workbench/Centered";
import { IconButton } from "../workbench/IconButton";
import { SplitPane } from "../workbench/SplitPane";
import { CodeText } from "./editor/CodeText";
import { MethodTag } from "./ExplorerRowContent";
import { LIVE_ROW, LiveList } from "./live/LiveList";
import { NumberInput } from "./NumberInput";
import { attempt, useApiPanel } from "./panelContext";
import { contentTypeOf, HeaderList } from "./response/ReportViews";
import { PartTitle } from "./RowTable";

interface Activity {
  readonly log: readonly MockLogEntry[];
  readonly clients: readonly MockClient[];
}

const NO_ACTIVITY: Activity = { log: [], clients: [] };

/** What called the server and who is connected to it. */
function useActivity(root: string): { activity: Activity; clear: () => void } {
  const [activity, setActivity] = useState(NO_ACTIVITY);
  const read = useCallback(() => mockApi.activity(root).then(setActivity, () => undefined), [root]);
  useMachineRead(read);
  useEffect(() => onApiNews("mock", (news) => news.root === root && void read()), [root, read]);
  return { activity, clear: () => void attempt("clear it", () => mockApi.clear(root)).then(read) };
}

function settingsOf({ port, cors, lan, delayMs, routeRequests, forwardUnmatched, forwardTo }: MockState): MockSettings {
  return { port, cors, lan, delayMs, routeRequests, forwardUnmatched, forwardTo };
}

const SWITCHES: ReadonlyArray<{ key: "cors" | "lan" | "routeRequests" | "forwardUnmatched"; label: string }> = [
  { key: "routeRequests", label: "Send this collection's requests to the mock" },
  { key: "cors", label: "Let web pages call it (CORS)" },
  { key: "lan", label: "Reachable from other devices on this network" },
  { key: "forwardUnmatched", label: "Pass on calls no request matches" },
];

function Settings({ mock, onChange }: { mock: MockState; onChange: (change: Partial<MockSettings>) => void }) {
  const [forwardTo, setForwardTo] = useState(mock.forwardTo);
  return (
    <div className="space-y-2.5 border-border/60 border-b px-3 py-3 text-xs">
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <NumberInput disabled={mock.running} label="Port" max={65_535} min={1} value={mock.port} onChange={(port) => onChange({ port })} />
        <NumberInput label="Delay every answer by" max={60_000} min={0} unit="ms" value={mock.delayMs} onChange={(delayMs) => onChange({ delayMs })} />
      </div>
      {SWITCHES.map(({ key, label }) => (
        <label key={key} className="flex w-fit cursor-pointer items-center gap-2">
          <Switch checked={mock[key]} disabled={key === "lan" && mock.running} onCheckedChange={(next) => onChange({ [key]: next })} />
          {label}
        </label>
      ))}
      {mock.forwardUnmatched ? (
        <Input
          aria-label="Pass them on to"
          className="max-w-80 font-mono"
          placeholder="https://api.example.com or {{baseUrl}}"
          size="sm"
          value={forwardTo}
          onBlur={() => forwardTo !== mock.forwardTo && onChange({ forwardTo })}
          onChange={(event) => setForwardTo(event.target.value)}
        />
      ) : null}
    </div>
  );
}

function Broadcast({ root, clients }: { root: string; clients: readonly MockClient[] }) {
  const [text, setText] = useState("");
  if (clients.length === 0) return null;
  const send = () => void attempt("send it", () => mockApi.broadcast(root, "text", text)).then((sent) => sent && setText(""));
  return (
    <form
      className="flex shrink-0 items-center gap-2 border-border/60 border-b px-3 py-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (text !== "") send();
      }}
    >
      <span className="shrink-0 text-muted-foreground text-xs">{clients.length} connected</span>
      <Input aria-label="Message to everyone connected" className="min-w-0 flex-1 font-mono" placeholder="Send to everyone connected" size="sm" value={text} onChange={(event) => setText(event.target.value)} />
      <Button disabled={text === ""} size="xs" type="submit">
        Send
      </Button>
    </form>
  );
}

const SOURCES: Readonly<Record<MockSource, string>> = {
  example: "example",
  recorded: "recorded",
  forwarded: "passed on",
  "not-found": "no match",
  "no-example": "no example",
  preflight: "CORS check",
  error: "error",
  socket: "socket",
};

function LogRow({ entry, picked, onPick }: { entry: MockLogEntry; picked: boolean; onPick: () => void }) {
  const { method, path, status, source, note, at } = entry;
  return (
    <button
      className={cn("flex w-full shrink-0 cursor-pointer items-center gap-2 border-border/50 border-b px-3 py-1.5 text-left font-mono text-xs hover:bg-accent/40", picked && "bg-accent", LIVE_ROW)}
      type="button"
      onClick={onPick}
    >
      <span className="shrink-0 text-[11px] text-muted-foreground/70 tabular-nums">{clockText(at)}</span>
      {source === "socket" ? <MethodTag className="w-8" method="" type="websocket" /> : <MethodTag className="w-8" method={method} type="http" />}
      <span className="min-w-0 flex-1 truncate">{path}</span>
      <span className="min-w-0 max-w-40 truncate font-sans text-[11px] text-muted-foreground">{note ?? SOURCES[source]}</span>
      {status > 0 ? <span className={cn("shrink-0 tabular-nums", statusTone(status))}>{status}</span> : null}
    </button>
  );
}

function Message({ title, headers, body }: { title: string; headers: MockLogEntry["requestHeaders"]; body: string }) {
  if (headers.length === 0 && body === "") return null;
  return (
    <>
      <PartTitle>{title}</PartTitle>
      <HeaderList headers={headers} />
      {body ? <CodeText contentType={contentTypeOf(headers)} label={title} text={body} /> : null}
    </>
  );
}

function LogDetail({ entry }: { entry: MockLogEntry }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <Message body={entry.requestBody} headers={entry.requestHeaders} title="The call" />
      <Message body={entry.responseBody} headers={entry.responseHeaders} title="The answer" />
    </div>
  );
}

function ServerBar({ root, mock }: { root: string; mock: MockState }) {
  const { reload } = useApiPanel();
  const toggle = () =>
    attempt(mock.running ? "stop the server" : "start the server", async () => {
      await (mock.running ? mockApi.stop(root) : mockApi.start(root));
      await reload();
    });
  return (
    <div className="flex shrink-0 items-center gap-2 border-border/60 border-b px-3 py-2 text-xs">
      <Button size="sm" variant={mock.running ? "outline" : "default"} onClick={() => void toggle()}>
        {mock.running ? <SquareIcon className="size-3 fill-current" /> : <PlayIcon className="size-3.5" />}
        {mock.running ? "Stop" : "Start"}
      </Button>
      {mock.running ? (
        <>
          <span className="size-2 shrink-0 rounded-full bg-success" />
          <span className="min-w-0 select-text truncate font-mono">{mock.url}</span>
          <IconButton label="Copy the address" onClick={() => void attempt("copy it", () => writeTextToClipboard(mock.url))}>
            <CopyIcon />
          </IconButton>
        </>
      ) : (
        <span className={cn("min-w-0", mock.error ? "text-destructive" : "text-muted-foreground")}>{mock.error ?? "Answers with each request's examples, on this machine."}</span>
      )}
    </div>
  );
}

export function MockTab({ collection }: { collection: Collection }) {
  const { reload } = useApiPanel();
  const { root, mock } = collection;
  const { activity, clear } = useActivity(root);
  const [picked, setPicked] = useState<string | null>(null);
  const entry = activity.log.find(({ id }) => id === picked) ?? null;
  const configure = (change: Partial<MockSettings>) =>
    void attempt("change the server", async () => {
      await mockApi.configure(root, { ...settingsOf(mock), ...change });
      await reload();
    });
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ServerBar mock={mock} root={root} />
      <Settings mock={mock} onChange={configure} />
      <Broadcast clients={activity.clients} root={root} />
      <PartTitle
        aside={
          <IconButton disabled={activity.log.length === 0} label="Clear" onClick={clear}>
            <BrushCleaningIcon />
          </IconButton>
        }
      >
        Calls
      </PartTitle>
      {activity.log.length === 0 ? (
        <Centered>{mock.running ? "Waiting for the first call." : "Calls show here while the server runs."}</Centered>
      ) : (
        <SplitPane
          bottom={entry ? <LogDetail entry={entry} /> : null}
          top={
            <LiveList length={activity.log.length}>
              {activity.log.map((item) => (
                <LogRow key={item.id} entry={item} picked={item.id === picked} onPick={() => setPicked(item.id === picked ? null : item.id)} />
              ))}
            </LiveList>
          }
          topShare={0.45}
        />
      )}
    </div>
  );
}
