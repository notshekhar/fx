/** Every request the project has sent, to look at and send again. */
import { EMPTY_BODY, EMPTY_DRAFT, type HistoryDetail, type HistoryEntry, NO_AUTH, type RequestDraft, row, withUrl } from "@oren/api-client";
import { BrushCleaningIcon, FilePlusIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { historyApi } from "~/api/client";
import { durationText, statusTone, whenText } from "~/api/format";
import { sendInTab, sends } from "~/api/sends";
import { cn } from "~/lib/utils";
import { useMachineRead } from "~/loop/machineReads";

import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Centered } from "../workbench/Centered";
import { IconButton } from "../workbench/IconButton";
import { SearchBox } from "../workbench/SearchBox";
import { SplitPane } from "../workbench/SplitPane";
import { CodeText } from "./editor/CodeText";
import { MethodTag } from "./ExplorerRowContent";
import { attempt, useApiPanel } from "./panelContext";
import { SentView } from "./response/ReportViews";
import { ResponsePane } from "./response/ResponsePane";
import { PartTitle } from "./RowTable";
import { useFileActions } from "./useFileActions";

const TYPING_PAUSE_MS = 150;

function useHistory(project: string, search: string) {
  const [entries, setEntries] = useState<readonly HistoryEntry[] | null>(null);
  const read = useCallback(() => attempt("read the history", async () => setEntries(await historyApi.list(project, search))), [project, search]);
  useMachineRead(read);
  return { entries, read };
}

function draftFrom({ name, sent }: HistoryDetail): RequestDraft {
  const { method, url, headers, body } = sent;
  const rows = headers.map(([header, value]) => row(header, value));
  const draft: RequestDraft = { ...EMPTY_DRAFT, name, method, auth: NO_AUTH, headers: rows, body: body === null ? EMPTY_BODY : { ...EMPTY_BODY, mode: "text", text: body } };
  return withUrl(draft, url);
}

function EntryRow({ entry, picked, onPick, onRemove }: { entry: HistoryEntry; picked: boolean; onPick: () => void; onRemove: () => void }) {
  const { method, url, name, status, durationMs, at } = entry;
  return (
    <li className={cn("group/entry flex h-8 items-center border-border/50 border-b pr-1.5 text-xs hover:bg-accent/40", picked && "bg-accent")}>
      <button className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 pl-3 text-left" type="button" onClick={onPick}>
        <MethodTag className="w-8" method={method} type="http" />
        <span className="max-w-[40%] shrink-0 truncate">{name}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground">{url}</span>
        <span className={cn("shrink-0 font-medium text-[11px] tabular-nums", statusTone(status))}>{status ?? "failed"}</span>
        <span className="w-14 shrink-0 text-right text-[11px] text-muted-foreground tabular-nums">{durationText(durationMs)}</span>
        <span className="shrink-0 text-[11px] text-muted-foreground/70 tabular-nums">{whenText(at)}</span>
      </button>
      <button aria-label="Remove from history" className="ml-1 shrink-0 cursor-pointer text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover/entry:opacity-100" type="button" onClick={onRemove}>
        <XIcon className="size-3.5" />
      </button>
    </li>
  );
}

function SaveAsRequest({ detail }: { detail: HistoryDetail }) {
  const { collections } = useApiPanel();
  const { createRequest } = useFileActions();
  return (
    <Menu>
      <MenuTrigger render={<Button disabled={collections.length === 0} size="xs" variant="outline" />}>
        <FilePlusIcon />
        Save as a request
      </MenuTrigger>
      <MenuPopup align="end">
        {collections.map(({ root, name }) => (
          <MenuItem key={root} onClick={() => void createRequest(root, root, { draft: draftFrom(detail) })}>
            In {name}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

function AnswerText({ detail: { error, responseText, contentType } }: { detail: HistoryDetail }) {
  if (error || !responseText) return <p className="select-text whitespace-pre-wrap break-words px-3 pb-3 text-muted-foreground text-xs">{error ?? "It had no text."}</p>;
  return <CodeText pretty contentType={contentType} label="The response" text={responseText} />;
}

function EntryDetail({ id, tabId, onSent }: { id: string; tabId: string; onSent: () => void }) {
  const [detail, setDetail] = useState<HistoryDetail | null>(null);
  const [resent, setResent] = useState(false);
  const sending = sends.useTab(tabId)?.sending ?? false;
  useEffect(() => {
    let current = true;
    void attempt("read that request", () => historyApi.entry(id)).then((found) => current && setDetail(found ?? null));
    return () => {
      current = false;
    };
  }, [id]);
  if (!detail) return null;
  const resend = () => {
    setResent(true);
    void sendInTab(tabId, (runId) => historyApi.resend(id, runId)).then(onSent);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-1.5 border-border/60 border-b px-2">
        <Button disabled={sending} size="xs" onClick={resend}>
          Send again
        </Button>
        <SaveAsRequest detail={detail} />
        <span className="min-w-0 flex-1 truncate px-1 text-right text-[11px] text-muted-foreground">{detail.environment ?? ""}</span>
      </div>
      {resent ? (
        <ResponsePane tabId={tabId} />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <SentView sent={detail.sent} />
          <PartTitle>{detail.error ? "What went wrong" : "The response"}</PartTitle>
          <AnswerText detail={detail} />
        </div>
      )}
    </div>
  );
}

export function HistoryTab({ tabId }: { tabId: string }) {
  const { project, ask } = useApiPanel();
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const { entries, read } = useHistory(project, search);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed]);
  const change = (couldnt: string, work: () => Promise<unknown>) => void attempt(couldnt, work).then(read);
  const clearAll = () =>
    ask({ title: "Clear this project's history?", body: "The requests stay; what they sent and got back is forgotten.", action: "Clear", onConfirm: () => change("clear it", () => historyApi.clear(project)) });
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1.5 border-border/60 border-b px-2 py-1.5">
        <SearchBox className="flex-1" label="Search by name, URL or status" value={typed} onChange={setTyped} />
        <IconButton disabled={!entries?.length} label="Clear the history" onClick={clearAll}>
          <BrushCleaningIcon />
        </IconButton>
      </div>
      {entries?.length === 0 ? (
        <Centered>{search ? `Nothing matches “${search}”.` : "What you send shows here."}</Centered>
      ) : (
        <SplitPane
          bottom={picked ? <EntryDetail key={picked} id={picked} tabId={tabId} onSent={() => void read()} /> : null}
          top={
            <ul className="min-h-0 flex-1 overflow-y-auto">
              {entries?.map((entry) => (
                <EntryRow
                  key={entry.id}
                  entry={entry}
                  picked={entry.id === picked}
                  onPick={() => setPicked(entry.id === picked ? null : entry.id)}
                  onRemove={() => {
                    if (entry.id === picked) setPicked(null);
                    change("remove it", () => historyApi.remove(entry.id));
                  }}
                />
              ))}
            </ul>
          }
          topShare={0.4}
        />
      )}
    </div>
  );
}
