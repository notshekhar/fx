/** Where a request goes, and the button that sends it. */
import { METHODS, paramProblems, type RequestDraft, withUrl } from "@oren/api-client";
import { type ReactNode, use, useMemo } from "react";

import { filesApi } from "~/api/client";
import { methodTone } from "~/api/format";
import { cn } from "~/lib/utils";

import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";
import { CodeField } from "./editor/CodeField";
import { urlMarks } from "./editor/urlMarks";
import { VariablesContext } from "./editor/VariablesContext";
import { attempt } from "./panelContext";

const IS_CURL = /^\s*\$?\s*curl\s/;

/** What a pasted command says about the call; the rest of the request stays as it was. */
function withPasted(draft: RequestDraft, { method, url, params, pathParams, headers, body, auth }: RequestDraft): RequestDraft {
  return { ...draft, method, url, params, pathParams, headers, body, auth };
}

const PICKER_CLASS = "flex h-full shrink-0 items-center rounded-l-lg border-border/60 border-r px-2.5 font-mono font-semibold text-[11px]";

interface Choice {
  readonly value: string;
  readonly label: string;
  readonly tone: string;
}

function Picker({ label, value, choices, onPick }: { label: string; value: string; choices: readonly Choice[]; onPick: (value: string) => void }) {
  const picked = choices.find((choice) => choice.value === value);
  return (
    <Menu>
      <MenuTrigger aria-label={label} className={cn(PICKER_CLASS, "cursor-pointer outline-none hover:bg-accent/50 focus-visible:bg-accent", picked?.tone)}>
        {picked?.label}
      </MenuTrigger>
      <MenuPopup align="start" className="min-w-28">
        <MenuRadioGroup value={value} onValueChange={(next: string) => onPick(next)}>
          {choices.map((choice) => (
            <MenuRadioItem key={choice.value} className={cn("font-mono font-semibold text-xs", choice.tone)} value={choice.value}>
              {choice.label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}

const SOCKET_TONE = "text-chip-violet-foreground";
const SOCKETS: readonly Choice[] = [
  { value: "ws", label: "WebSocket", tone: SOCKET_TONE },
  { value: "socketio", label: "Socket.IO", tone: SOCKET_TONE },
];

function methodChoices(method: string): Choice[] {
  const offered: readonly string[] = METHODS.includes(method as (typeof METHODS)[number]) ? METHODS : [method, ...METHODS];
  return offered.map((name) => ({ value: name, label: name, tone: methodTone(name) }));
}

/** What the URL is called with: a method, or the protocol of a connection. */
function Kind({ draft, onChange }: { draft: RequestDraft; onChange: (draft: RequestDraft) => void }) {
  if (draft.type === "udp") return <span className={cn(PICKER_CLASS, SOCKET_TONE)}>UDP</span>;
  if (draft.type === "websocket") {
    return <Picker choices={SOCKETS} label="Protocol" value={draft.socketIO ? "socketio" : "ws"} onPick={(value) => onChange({ ...draft, socketIO: value === "socketio" })} />;
  }
  const method = draft.method.toUpperCase();
  return <Picker choices={methodChoices(method)} label="Method" value={method} onPick={(next) => onChange({ ...draft, method: next })} />;
}

export function UrlBar({ draft, placeholder, onChange, onEnter, children }: { draft: RequestDraft; placeholder: string; onChange: (draft: RequestDraft) => void; onEnter: () => void; children: ReactNode }) {
  const known = use(VariablesContext);
  const highlight = useMemo(() => urlMarks(paramProblems(draft.pathParams, known)), [draft.pathParams, known]);
  const paste = (text: string) => {
    if (!IS_CURL.test(text)) return false;
    void attempt("read that command", async () => onChange(withPasted(draft, await filesApi.importCurl(text))));
    return true;
  };
  return (
    <div className="flex shrink-0 items-center gap-1.5 px-2 pt-2 pb-1">
      <div className="flex h-8 min-w-0 flex-1 items-center rounded-lg border border-input bg-background transition-colors focus-within:border-ring dark:bg-input/32">
        <Kind draft={draft} onChange={onChange} />
        <CodeField className="px-2.5" focusOnMount={draft.url === ""} highlight={highlight} label="URL" placeholder={placeholder} value={draft.url} onChange={(url) => onChange(withUrl(draft, url))} onEnter={onEnter} onPasteText={paste} />
      </div>
      {children}
    </div>
  );
}
