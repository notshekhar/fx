/** Writing a message for a live connection, and the ones saved with the request. */
import type { RequestDraft, SocketMessage } from "@oren/api-client";
import { BookmarkPlusIcon, XIcon } from "lucide-react";
import { type KeyboardEvent, useState } from "react";

import { sendMessage, sockets } from "~/api/sockets";
import { cn } from "~/lib/utils";

import { PickSelect } from "../automation/fields";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Centered } from "../workbench/Centered";
import { IconButton } from "../workbench/IconButton";
import { hasMod, modLabel } from "../workbench/shortcutLabel";
import { CodeEditor } from "./editor/CodeEditor";
import { PartTitle } from "./RowTable";

export const MESSAGE_TYPES = [
  { value: "json", label: "JSON" },
  { value: "text", label: "Text" },
  { value: "hex", label: "Hex bytes" },
];

const NEW: SocketMessage = { name: "", type: "json", data: "", event: "message" };

interface SavedMessagesProps {
  readonly messages: readonly SocketMessage[];
  readonly picked: number | null;
  readonly socketIO: boolean;
  readonly canSend: boolean;
  readonly onPick: (index: number) => void;
  readonly onSend: (message: SocketMessage) => void;
  readonly onRemove: (index: number) => void;
}

function SavedMessages({ messages, picked, socketIO, canSend, onPick, onSend, onRemove }: SavedMessagesProps) {
  return (
    <div className="flex w-48 shrink-0 flex-col overflow-y-auto border-border/60 border-l">
      <PartTitle>Saved messages</PartTitle>
      {messages.length === 0 ? <Centered>Save one to send it again.</Centered> : null}
      {messages.map((message, index) => (
        <div key={index} className={cn("group/message mx-1 flex h-7 shrink-0 items-center rounded-md pr-1 text-xs hover:bg-accent/60", picked === index && "bg-accent")}>
          <button className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 px-2 text-left" type="button" onClick={() => onPick(index)}>
            <span className="min-w-0 truncate">{message.name || message.data}</span>
            <span className="ml-auto max-w-[45%] shrink-0 truncate font-mono text-[10px] text-muted-foreground group-hover/message:hidden">{socketIO ? message.event : message.type}</span>
          </button>
          {canSend ? (
            <button className="hidden shrink-0 cursor-pointer rounded px-1.5 font-medium text-[11px] text-primary hover:underline group-focus-within/message:block group-hover/message:block" type="button" onClick={() => onSend(message)}>
              {socketIO ? "Emit" : "Send"}
            </button>
          ) : null}
          <button aria-label={`Remove ${message.name}`} className="hidden shrink-0 cursor-pointer text-muted-foreground hover:text-foreground group-focus-within/message:block group-hover/message:block" type="button" onClick={() => onRemove(index)}>
            <XIcon className="size-3" />
          </button>
        </div>
      ))}
    </div>
  );
}

/** What is typed is one of the saved messages, or one that isn't saved yet. */
function useMessage(messages: readonly SocketMessage[], onSaved: (messages: readonly SocketMessage[]) => void) {
  const [picked, setPicked] = useState<number | null>(messages.length > 0 ? 0 : null);
  const [loose, setLoose] = useState<SocketMessage>(NEW);
  const message = (picked === null ? undefined : messages[picked]) ?? loose;
  const change = (fields: Partial<SocketMessage>) => {
    const next = { ...message, ...fields };
    if (message === loose) setLoose(next);
    else onSaved(messages.with(picked!, next));
  };
  const saveNew = () => {
    onSaved([...messages, { ...message, name: `Message ${messages.length + 1}` }]);
    setPicked(messages.length);
    setLoose(NEW);
  };
  const remove = (index: number) => {
    onSaved(messages.toSpliced(index, 1));
    setPicked(null);
  };
  return { picked, setPicked, message, isSaved: message !== loose, change, saveNew, remove };
}

export function MessagesEditor({ tabId, draft, onChange }: { tabId: string; draft: RequestDraft; onChange: (change: Partial<RequestDraft>) => void }) {
  const { picked, setPicked, message, isSaved, change, saveNew, remove } = useMessage(draft.messages, (messages) => onChange({ messages }));
  const open = sockets.useTab(tabId)?.status === "open";
  const send = () => void sendMessage(tabId, message);
  const onKeyDownCapture = (event: KeyboardEvent) => {
    if (!open || event.key !== "Enter" || !hasMod(event)) return;
    event.preventDefault();
    event.stopPropagation();
    send();
  };
  return (
    <div className="flex min-h-0 flex-1" onKeyDownCapture={onKeyDownCapture}>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-9 shrink-0 items-center gap-1.5 px-2">
          <PickSelect className="h-6 min-h-0 w-24 min-w-0 shrink-0 text-xs sm:min-h-6" label="Kind of message" options={MESSAGE_TYPES} value={message.type} onChange={(type) => change({ type })} />
          {draft.socketIO ? <Input aria-label="Event" className="max-w-32 font-mono" placeholder="event" size="sm" value={message.event} onChange={(event) => change({ event: event.target.value })} /> : null}
          {isSaved ? <Input aria-label="Name" className="max-w-32" size="sm" value={message.name} onChange={(event) => change({ name: event.target.value })} /> : null}
          <span className="flex-1" />
          <IconButton label="Save as a new message" onClick={saveNew}>
            <BookmarkPlusIcon />
          </IconButton>
          <Button disabled={!open} size="xs" title={open ? modLabel("↵") : "Connect first"} onClick={send}>
            {draft.socketIO ? "Emit" : "Send"}
          </Button>
        </div>
        <CodeEditor key={message.type} label="Message" language={message.type === "json" ? "json" : "text"} placeholder={message.type === "hex" ? "48 65 6c 6c 6f" : ""} value={message.data} onChange={(data) => change({ data })} />
      </div>
      <SavedMessages
        canSend={open}
        messages={draft.messages}
        picked={isSaved ? picked : null}
        socketIO={draft.socketIO}
        onPick={setPicked}
        onRemove={remove}
        onSend={(saved) => void sendMessage(tabId, saved)}
      />
    </div>
  );
}
