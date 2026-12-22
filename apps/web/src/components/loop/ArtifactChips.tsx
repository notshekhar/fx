/**
 * `artifact_list` and `artifact_read` in the transcript: no tool line, just
 * the artifacts as chips — kind icon, title, kind and version — each opening
 * its artifact beside the chat.
 */
import { use, useCallback } from "react";

import { useRightPanelStore } from "~/rightPanelStore";
import { useArtifact, type ArtifactKind } from "../../loop/artifacts";
import { ArtifactThreadContext } from "./ArtifactCard";
import { ArtifactKindIcon, artifactKindLabel } from "./artifactKind";
import { ARTIFACT_LIST_TOOL, listedArtifactsOf, type ListedArtifact } from "./artifactToolCard";
import { ChipDetail, ChipList, OREN_CHIP_CLASS, hasListFilter, LISTED_CHIPS, PendingOrFailed, stringArg } from "./orenToolParts";
import type { LoopToolEntry } from "./loopEntry";

const LIST_VERBS = { running: "Looking through artifacts", failed: "Couldn't list artifacts" };
const READ_VERBS = { running: "Reading artifact", failed: "Couldn't read artifact" };

function ArtifactChip({ artifact }: { readonly artifact: ListedArtifact }) {
  const threadRef = use(ArtifactThreadContext);
  const open = useCallback(() => {
    if (threadRef) useRightPanelStore.getState().openArtifact(threadRef, artifact);
  }, [artifact, threadRef]);
  const detail = [artifactKindLabel(artifact.kind), artifact.version === null ? null : `v${artifact.version}`]
    .filter(Boolean)
    .join(" · ");
  return (
    <button className={OREN_CHIP_CLASS} disabled={!threadRef} onClick={open} title={`Open ${artifact.title}`} type="button">
      <ArtifactKindIcon className="text-muted-foreground group-hover/fxchip:text-foreground" kind={artifact.kind} />
      <span className="min-w-0 truncate font-medium text-foreground/85">{artifact.title}</span>
      <ChipDetail>{detail}</ChipDetail>
    </button>
  );
}

/** `artifact_read` answers with the content alone, so the chip reads its title from the artifact. */
function ReadArtifactChip({ id }: { readonly id: string }) {
  const { artifact } = useArtifact(id);
  const kind: ArtifactKind | null = artifact?.kind ?? null;
  return (
    <div className="py-0.5">
      <ArtifactChip artifact={{ id, title: artifact?.title ?? "Artifact", kind, version: artifact?.version ?? null }} />
    </div>
  );
}

export function ArtifactChipsRow({ tool }: { readonly tool: LoopToolEntry }) {
  const isList = tool.name === ARTIFACT_LIST_TOOL;
  if (tool.isPartial || tool.isError) {
    return (
      <PendingOrFailed
        error={tool.output}
        failed={tool.isError && !tool.isPartial}
        subject={stringArg(tool.args, "search") || stringArg(tool.args, "grep")}
        verbs={isList ? LIST_VERBS : READ_VERBS}
      />
    );
  }
  if (!isList) {
    const id = stringArg(tool.args, "id");
    return id ? <ReadArtifactChip id={id} /> : null;
  }
  const listed = listedArtifactsOf(tool.output);
  if (!listed) return null;
  return (
    <ChipList empty={emptyArtifactsText(tool.args)} total={listed.total}>
      {listed.artifacts.slice(0, LISTED_CHIPS).map((artifact) => (
        <ArtifactChip artifact={artifact} key={artifact.id} />
      ))}
    </ChipList>
  );
}

/** artifact_list reads the folder's artifacts by default, or the thread's own with `this_thread`. */
function emptyArtifactsText(args: Record<string, unknown>): string {
  if (hasListFilter(args)) return "No artifacts matched";
  return args["this_thread"] === true ? "No artifacts in this thread yet" : "No artifacts in this folder yet";
}
