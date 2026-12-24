/** How the mock server behaves on this request's live connections. */
import type { MockState, RequestDraft, SocketMessage, SocketMock, SocketReply } from "@oren/api-client";
import { PlusIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { PickSelect } from "../automation/fields";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import { Switch } from "../ui/switch";
import { IconButton } from "../workbench/IconButton";
import { CodeField } from "./editor/CodeField";
import { languageExtension } from "./editor/languages";
import { VariablesContext } from "./editor/VariablesContext";
import { MESSAGE_TYPES } from "./MessagesEditor";
import { NumberInput } from "./NumberInput";
import { PartTitle } from "./RowTable";

type Outgoing = Pick<SocketMessage, "type" | "data">;

function OutgoingFields({ value, onChange }: { value: Outgoing; onChange: (change: Partial<Outgoing>) => void }) {
  return (
    <>
      <PickSelect className="h-6 min-h-0 w-24 min-w-0 shrink-0 text-xs sm:min-h-6" label="Kind of message" options={MESSAGE_TYPES} value={value.type} onChange={(type) => onChange({ type })} />
      <div className="flex h-7 min-w-32 flex-1 items-center rounded-md border border-input px-2 focus-within:border-ring">
        <CodeField key={value.type} highlight={value.type === "json" ? languageExtension("json") : []} label="Message" placeholder='{ "hello": "{{$randomFirstName}}" }' value={value.data} onChange={(data) => onChange({ data })} />
      </div>
    </>
  );
}

function Line({ children, onRemove }: { children: ReactNode; onRemove: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2">
      {children}
      <IconButton label="Remove" onClick={onRemove}>
        <XIcon />
      </IconButton>
    </div>
  );
}

function ReplyLine({ reply, onChange, onRemove }: { reply: SocketReply; onChange: (reply: SocketReply) => void; onRemove: () => void }) {
  const change = (fields: Partial<SocketReply>) => onChange({ ...reply, ...fields });
  return (
    <Line onRemove={onRemove}>
      <Checkbox aria-label="Use this reply" checked={reply.enabled} className="sm:size-3.5" onCheckedChange={(enabled) => change({ enabled })} />
      <Input aria-label="When a message has" className="w-40 shrink-0 font-mono" placeholder="text, /regex/, type=ping" size="sm" value={reply.match} onChange={(event) => change({ match: event.target.value })} />
      <OutgoingFields value={reply} onChange={change} />
      <NumberInput label="after" max={60_000} min={0} unit="ms" value={reply.delayMs} onChange={(delayMs) => change({ delayMs })} />
    </Line>
  );
}

const AddButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <Button size="xs" variant="ghost" onClick={onClick}>
    <PlusIcon />
    {label}
  </Button>
);

/** What a reply's rule may say, and what its answer can use. */
const RULES = [
  ["ping", "has the text"],
  ["/^get \\d+/", "fits a pattern"],
  ["type=ping", "is JSON with that field"],
  ["", "empty fits every message"],
] as const;

function Hint({ children }: { children: ReactNode }) {
  return <p className="select-text px-3 pb-2 text-[11px] text-muted-foreground leading-relaxed">{children}</p>;
}

const Code = ({ children }: { children: string }) => <code className="rounded bg-muted px-1 font-mono text-foreground/80">{children}</code>;

function ReplyHints() {
  return (
    <Hint>
      {RULES.map(([rule, meaning]) => (
        <span key={meaning} className="mr-3 inline-block">
          {rule ? <Code>{rule}</Code> : null} {meaning}
        </span>
      ))}
      <br />
      An answer can use <Code>{"{{message.field}}"}</Code> from the message it answers, and <Code>{"{{$randomFirstName}}"}</Code>.
    </Hint>
  );
}

/** Where the mock of this request is reached. */
function Address({ draft: { type, url, socketIO }, mock }: { draft: RequestDraft; mock: MockState }) {
  const path = /^(?:\w+:\/\/)?[^/?#]*(\/[^?#]*)?/.exec(url)?.[1] ?? "/";
  const address = type === "udp" ? `udp://127.0.0.1:${mock.port}` : `ws://127.0.0.1:${mock.port}${path}`;
  return (
    <Hint>
      {mock.running ? "Answers at " : "Once the collection's mock server runs, answers at "}
      <Code>{address}</Code>
      {socketIO ? ". The mock speaks plain WebSocket, not Socket.IO's packets." : ""}
      {type === "udp" ? ". Every UDP request shares that port; the replies below decide whose message it is." : ""}
    </Hint>
  );
}

function Greetings({ messages, onChange }: { messages: readonly SocketMessage[]; onChange: (messages: readonly SocketMessage[]) => void }) {
  return (
    <>
      <PartTitle aside={<AddButton label="Add" onClick={() => onChange([...messages, { name: "", type: "json", data: "", event: "message" }])} />}>When someone connects, send</PartTitle>
      {messages.map((message, index) => (
        <Line key={index} onRemove={() => onChange(messages.toSpliced(index, 1))}>
          <OutgoingFields value={message} onChange={(fields) => onChange(messages.with(index, { ...message, ...fields }))} />
        </Line>
      ))}
    </>
  );
}

export function SocketMockEditor({ draft, mock: server, onChange }: { draft: RequestDraft; mock: MockState; onChange: (change: Partial<RequestDraft>) => void }) {
  const { socketMock: mock, type } = draft;
  const { echo, onConnect, replies } = mock;
  const change = (fields: Partial<SocketMock>) => onChange({ socketMock: { ...mock, ...fields } });
  return (
    <VariablesContext value={null}>
      <div className="min-h-0 flex-1 overflow-y-auto pt-2.5 pb-1">
        <Address draft={draft} mock={server} />
        <label className="flex cursor-pointer items-center gap-2 px-3 py-2 text-xs">
          <Switch checked={echo} onCheckedChange={(next) => change({ echo: next })} />
          Send back every message no reply fits
        </label>
        {type === "udp" ? null : <Greetings messages={onConnect} onChange={(next) => change({ onConnect: next })} />}
        <PartTitle aside={<AddButton label="Add" onClick={() => change({ replies: [...replies, { match: "", type: "json", data: "", event: "message", delayMs: 0, enabled: true }] })} />}>When a message fits, reply</PartTitle>
        <ReplyHints />
        {replies.map((reply, index) => (
          <ReplyLine key={index} reply={reply} onChange={(next) => change({ replies: replies.with(index, next) })} onRemove={() => change({ replies: replies.toSpliced(index, 1) })} />
        ))}
      </div>
    </VariablesContext>
  );
}
