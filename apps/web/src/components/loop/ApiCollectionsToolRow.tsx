/** What an agent did in the project's API collections: a request as a chip that opens it, anything else by name. */
import { ArrowRightLeftIcon, FolderIcon, LayersIcon, LibraryIcon, type LucideIcon, VariableIcon } from "lucide-react";
import { type ReactNode, use } from "react";

import { openApiRequest } from "../../api/openApiRequest";
import { MethodTag } from "../api/ExplorerRowContent";
import { ArtifactThreadContext } from "./ArtifactCard";
import type { LoopToolEntry } from "./loopEntry";
import { isRecord, parsedToolOutput } from "./orenToolOutput";
import { ChipDetail, OREN_CHIP_CLASS, PendingOrFailed, stringArg } from "./orenToolParts";

export const API_COLLECTIONS_TOOL = "oren__api_collections";

interface Wording {
  readonly running: string;
  readonly done: string;
  /** Finishes "Couldn't …". */
  readonly couldnt: string;
  readonly icon: LucideIcon;
}

const WORDINGS: Readonly<Record<string, Wording>> = {
  list: { running: "Looking at the API collections", done: "Looked at the API collections", couldnt: "look at the API collections", icon: LibraryIcon },
  get_request: { running: "Reading a request", done: "Read", couldnt: "read the request", icon: ArrowRightLeftIcon },
  add_request: { running: "Adding a request", done: "Added", couldnt: "add the request", icon: ArrowRightLeftIcon },
  update_request: { running: "Changing a request", done: "Changed", couldnt: "change the request", icon: ArrowRightLeftIcon },
  delete_request: { running: "Deleting a request", done: "Deleted", couldnt: "delete the request", icon: ArrowRightLeftIcon },
  add_folder: { running: "Adding a folder", done: "Added folder", couldnt: "add the folder", icon: FolderIcon },
  update_folder: { running: "Changing a folder", done: "Changed folder", couldnt: "change the folder", icon: FolderIcon },
  delete_folder: { running: "Deleting a folder", done: "Deleted folder", couldnt: "delete the folder", icon: FolderIcon },
  add_collection: { running: "Adding a collection", done: "Added collection", couldnt: "add the collection", icon: LibraryIcon },
  update_collection: { running: "Changing a collection", done: "Changed collection", couldnt: "change the collection", icon: LibraryIcon },
  delete_collection: { running: "Deleting a collection", done: "Deleted collection", couldnt: "delete the collection", icon: LibraryIcon },
  set_variables: { running: "Setting variables", done: "Set variables in", couldnt: "set the variables", icon: VariableIcon },
  delete_environment: { running: "Deleting an environment", done: "Deleted environment", couldnt: "delete the environment", icon: LayersIcon },
  use_environment: { running: "Choosing an environment", done: "Now using environment", couldnt: "choose the environment", icon: LayersIcon },
};
const UNKNOWN: Wording = { running: "Working on the API collections", done: "Worked on the API collections", couldnt: "work on the API collections", icon: LibraryIcon };

/** What the call was about, by the most telling of its arguments. */
const subjectOf = (args: Record<string, unknown>) => ["request", "name", "folder", "environment", "collection"].map((key) => stringArg(args, key)).find((text) => text !== "") ?? "";

interface Chip {
  readonly wording: Wording;
  readonly text: (key: string) => string;
}

function ChipContent({ wording: { icon: Icon, done }, text, children }: Chip & { children?: ReactNode }) {
  const [name, collection] = [text("name"), text("collection")];
  return (
    <>
      <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate text-muted-foreground">{done}</span>
      {children}
      {name ? <span className="min-w-0 truncate font-medium text-foreground/85">{name}</span> : null}
      {collection && collection !== name ? <ChipDetail>{collection}</ChipDetail> : null}
    </>
  );
}

/** A request that is there to be opened. */
function RequestChip({ wording, text }: Chip) {
  const threadRef = use(ArtifactThreadContext);
  return (
    <button className={`${OREN_CHIP_CLASS} cursor-pointer`} disabled={!threadRef} title="Open in the API panel" type="button" onClick={() => threadRef && openApiRequest(threadRef, text("project"), text("root"), text("path"))}>
      <ChipContent text={text} wording={wording}>
        <MethodTag method={text("method")} type={text("type")} />
      </ChipContent>
    </button>
  );
}

export function ApiCollectionsToolRow({ tool }: { readonly tool: LoopToolEntry }) {
  const action = stringArg(tool.args, "action");
  const wording = WORDINGS[action] ?? UNKNOWN;
  if (tool.isPartial || tool.isError) {
    const verbs = { running: wording.running, failed: `Couldn't ${wording.couldnt}` };
    return <PendingOrFailed error={tool.output} failed={tool.isError && !tool.isPartial} subject={subjectOf(tool.args)} verbs={verbs} />;
  }
  const output = parsedToolOutput(tool.output);
  const text = (key: string) => (isRecord(output) ? stringArg(output, key) : "");
  const opens = text("method") !== "" && text("path") !== "" && action !== "delete_request";
  const note = text("note");
  return (
    <div className="py-0.5">
      {opens ? (
        <RequestChip text={text} wording={wording} />
      ) : (
        <div className={OREN_CHIP_CLASS}>
          <ChipContent text={text} wording={wording} />
        </div>
      )}
      {note ? <p className="mt-1 text-muted-foreground text-xs">{note}</p> : null}
    </div>
  );
}
