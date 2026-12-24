/** One request: where it goes, what it carries, and what came back. */
import { type ApiResponse, type Collection, type CopyFormat, isSocket, isSupported, missingIn, row, type RequestDraft } from "@oren/api-client";
import { EllipsisIcon } from "lucide-react";
import { useCallback } from "react";

import { useVariables } from "~/api/collections";
import { sendApi } from "~/api/client";
import { cancelSend, sendRequest, sends } from "~/api/sends";
import { connectSocket, disconnectSocket, isLive, sockets } from "~/api/sockets";
import { showSection } from "~/api/tabSections";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";

import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuSub, MenuSubPopup, MenuSubTrigger, MenuTrigger } from "../ui/menu";
import { Centered } from "../workbench/Centered";
import { modLabel } from "../workbench/shortcutLabel";
import { SplitPane } from "../workbench/SplitPane";
import { DocumentFrame, SaveButton } from "./DocumentFrame";
import { EnvironmentPicker } from "./EnvironmentPicker";
import { newExample } from "./ExamplesEditor";
import { useKnownVariables, VariablesContext } from "./editor/VariablesContext";
import { MissingBar } from "./MissingBar";
import { attempt } from "./panelContext";
import { RequestSections } from "./RequestSections";
import { ResponsePane } from "./response/ResponsePane";
import { SocketLog } from "./live/SocketLog";
import { UrlBar } from "./UrlBar";
import { type FileTab, useDocument } from "./useDocument";

const COPY_LABELS: Readonly<Record<CopyFormat, string>> = {
  curl: "cURL",
  fetch: "JavaScript fetch",
  python: "Python requests",
  httpie: "HTTPie",
  http: "Raw HTTP",
  url: "URL",
};

const NO_ROWS: RequestDraft["variables"] = [];

function urlHint({ type, socketIO }: RequestDraft): string {
  if (type === "udp") return "udp://127.0.0.1:9000";
  if (type === "websocket") return socketIO ? "https://example.com, or https://example.com/namespace" : "wss://example.com/socket";
  return "https://api.example.com/users/:id";
}

/** Cancelling a stream's request is only the way to end it. */
const stopLabel = (live: boolean, streaming: boolean) => (live ? "Disconnect" : streaming ? "Stop" : "Cancel");

function exampleFrom(response: ApiResponse, number: number) {
  const { status, contentType, text } = response;
  const bodyType = contentType.includes("event-stream") ? "sse" : contentType.includes("json") ? "json" : contentType.includes("html") ? "html" : contentType.includes("xml") ? "xml" : "text";
  return { ...newExample(`${status} ${response.statusText}`.trim() || `Example ${number}`), status, bodyType, body: text ?? "", headers: contentType ? [row("Content-Type", contentType)] : [] };
}

function MoreMenu({ tab, draft, unsaved, onRevert }: { tab: FileTab; draft: RequestDraft; unsaved: boolean; onRevert: () => void }) {
  const copyAs = (format: CopyFormat) =>
    attempt("copy it", async () => {
      const { text } = await sendApi.copyAs({ root: tab.root, path: tab.path, draft }, format);
      await writeTextToClipboard(text);
    });
  return (
    <Menu>
      <MenuTrigger render={<Button aria-label="More" className="text-muted-foreground" size="icon-xs" variant="ghost" />}>
        <EllipsisIcon />
      </MenuTrigger>
      <MenuPopup align="end" className="min-w-44">
        {isSocket(draft.type) ? null : (
          <>
            <MenuSub>
              <MenuSubTrigger>Copy as</MenuSubTrigger>
              <MenuSubPopup>
                {Object.entries(COPY_LABELS).map(([format, label]) => (
                  <MenuItem key={format} onClick={() => void copyAs(format as CopyFormat)}>
                    {label}
                  </MenuItem>
                ))}
              </MenuSubPopup>
            </MenuSub>
            <MenuSeparator />
          </>
        )}
        <MenuItem disabled={!unsaved} onClick={onRevert}>
          Undo unsaved changes
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}

/** Send and Cancel, or Connect and Disconnect. */
function GoButton({ tabId, live, onGo }: { tabId: string; live: boolean; onGo: () => void }) {
  const { sending = false, streaming = false } = sends.useTab(tabId) ?? {};
  const connected = isLive(sockets.useTab(tabId));
  if (live ? connected : sending) {
    return (
      <Button className="shrink-0" size="sm" variant="outline" onClick={() => (live ? disconnectSocket(tabId) : cancelSend(tabId))}>
        {stopLabel(live, streaming)}
      </Button>
    );
  }
  return (
    <Button className="shrink-0" size="sm" title={modLabel("↵")} onClick={onGo}>
      {live ? "Connect" : "Send"}
    </Button>
  );
}

function NameField({ name, onChange }: { name: string; onChange: (name: string) => void }) {
  return (
    <input
      aria-label="Request name"
      className="h-6 min-w-0 flex-1 truncate rounded-md bg-transparent px-1.5 font-medium text-foreground text-xs outline-none hover:bg-accent/50 focus:bg-accent/50"
      placeholder="Name"
      spellCheck={false}
      value={name}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function RequestTab({ tab, collection }: { tab: FileTab; collection: Collection }) {
  const { document, unsaved, edit, save, revert } = useDocument(tab, "request");
  const { id, root, path } = tab;
  const draft = document?.draft;
  const known = useKnownVariables(useVariables(root, path, draft?.variables ?? NO_ROWS, collection));
  const go = useCallback(() => {
    if (!draft) return;
    if (isSocket(draft.type)) void connectSocket(id, { root, path, draft });
    else void sendRequest(id, root, path, draft);
  }, [id, root, path, draft]);

  return (
    <VariablesContext value={known}>
      <DocumentFrame document={document} revert={revert} save={save} onRun={go}>
        {(shown) => {
          if (!isSupported(shown.type)) return <Centered>oren can't send “{shown.type}” requests yet. The file is left as it is.</Centered>;
          const live = isSocket(shown.type);
          const missing = missingIn(shown, known);
          const saveExample = (response: ApiResponse) => {
            edit({ examples: [...shown.examples, exampleFrom(response, shown.examples.length + 1)] });
            showSection(id, "request", "mock");
          };
          return (
            <>
              <div className="flex shrink-0 items-center gap-1 px-2 pt-1.5">
                <NameField name={shown.name} onChange={(name) => edit({ name })} />
                <EnvironmentPicker collection={collection} />
                <SaveButton saving={document?.saving ?? false} unsaved={unsaved} onSave={() => void save()} />
                <MoreMenu draft={shown} tab={tab} unsaved={unsaved} onRevert={() => void revert()} />
              </div>
              <UrlBar draft={shown} placeholder={urlHint(shown)} onChange={edit} onEnter={go}>
                <GoButton live={live} tabId={id} onGo={go} />
              </UrlBar>
              <MissingBar collection={collection} missing={missing} tabId={id} />
              <SplitPane
                bottom={live ? <SocketLog tabId={id} /> : <ResponsePane tabId={id} onSaveExample={saveExample} />}
                top={<RequestSections draft={shown} missing={missing} mock={collection.mock} tabId={id} onChange={edit} />}
                topShare={0.42}
              />
            </>
          );
        }}
      </DocumentFrame>
    </VariablesContext>
  );
}
