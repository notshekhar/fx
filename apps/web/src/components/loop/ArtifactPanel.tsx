/**
 * Artifacts in the right panel: one artifact per tab (`ArtifactPanel`) and
 * the folder's list of them (`ArtifactsListPanel`). Both follow the agent
 * live — an `artifact_update` redraws the open tab at its new version.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { ScopedThreadRef } from "@loop/contracts";
import { CheckIcon, ChevronRightIcon, CopyIcon, LoaderCircleIcon, RotateCwIcon } from "lucide-react";

import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useRightPanelStore, type RightPanelSurface } from "~/rightPanelStore";
import { formatRelativeTimeLabel } from "~/timestampFormat";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useArtifact, useFolderArtifacts, type Artifact } from "../../loop/artifacts";
import { ArtifactContent } from "./ArtifactContent";
import { ArtifactKindIcon, artifactKindLabel } from "./artifactKind";

type ArtifactSurface = Extract<RightPanelSurface, { kind: "artifact" }>;

function PanelNote({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center px-6 text-center text-xs leading-relaxed text-muted-foreground">
      {children}
    </div>
  );
}

function PanelLoading() {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center text-muted-foreground">
      <LoaderCircleIcon className="size-5 animate-spin" />
    </div>
  );
}

function HeaderAction({
  label,
  onClick,
  children,
}: {
  readonly label: string;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={label}
            className="shrink-0 text-muted-foreground hover:text-foreground"
            onClick={onClick}
            size="icon-xs"
            variant="ghost"
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipPopup side="bottom">{label}</TooltipPopup>
    </Tooltip>
  );
}

function ArtifactHeader({ artifact, onReload }: { readonly artifact: Artifact; readonly onReload: () => void }) {
  const { copyToClipboard, isCopied } = useCopyToClipboard({ target: "artifact" });
  const copyLabel = isCopied ? "Copied" : "Copy content";
  return (
    <div className="surface-subheader gap-2 px-3" data-surface-subheader>
      <ArtifactKindIcon className="text-muted-foreground" kind={artifact.kind} />
      <span className="min-w-0 truncate font-medium text-foreground text-xs" title={artifact.title}>
        {artifact.title}
      </span>
      <span className="shrink-0 text-[11px] text-muted-foreground/60">
        {artifactKindLabel(artifact.kind)}
        {artifact.language ? ` · ${artifact.language}` : ""}
      </span>
      <span className="shrink-0 rounded bg-muted/70 px-1.5 py-px font-medium text-[10.5px] text-muted-foreground tabular-nums">
        v{artifact.version}
      </span>
      <span className="min-w-0 flex-1" />
      {artifact.kind === "html" ? (
        <HeaderAction label="Reload page" onClick={onReload}>
          <RotateCwIcon className="size-3.5" />
        </HeaderAction>
      ) : null}
      <HeaderAction label={copyLabel} onClick={() => copyToClipboard(artifact.content, undefined)}>
        {isCopied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
      </HeaderAction>
    </div>
  );
}

/** Keeps the tab's name and icon in step with the artifact (an update can rename it). */
function useSyncTab(threadRef: ScopedThreadRef | null, surface: ArtifactSurface, artifact: Artifact | null) {
  useEffect(() => {
    if (!threadRef || !artifact) return;
    if (artifact.title === surface.title && artifact.kind === surface.artifactKind) return;
    useRightPanelStore.getState().openArtifact(threadRef, artifact);
  }, [artifact, surface.artifactKind, surface.title, threadRef]);
}

export function ArtifactPanel({
  surface,
  threadRef,
}: {
  readonly surface: ArtifactSurface;
  readonly threadRef: ScopedThreadRef | null;
}) {
  const { artifact, loading, error } = useArtifact(surface.resourceId);
  // A remount is what reloads an iframe; a new version already does that by
  // changing its srcdoc, so this is for a page that ran itself into a corner.
  const [generation, setGeneration] = useState(0);
  const reload = useCallback(() => setGeneration((value) => value + 1), []);
  useSyncTab(threadRef, surface, artifact);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
      {artifact ? (
        <>
          <ArtifactHeader artifact={artifact} onReload={reload} />
          <div className="flex min-h-0 flex-1 flex-col" key={generation}>
            <ArtifactContent artifact={artifact} threadRef={threadRef} />
          </div>
        </>
      ) : loading ? (
        <PanelLoading />
      ) : (
        <PanelNote>{error ? `Could not open “${surface.title || "this artifact"}”: ${error}` : "This artifact no longer exists."}</PanelNote>
      )}
    </div>
  );
}

function ArtifactRow({ artifact, onOpen }: { readonly artifact: Artifact; readonly onOpen: (artifact: Artifact) => void }) {
  return (
    <button
      className="group flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70"
      onClick={() => onOpen(artifact)}
      type="button"
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted/60 text-muted-foreground group-hover:text-foreground">
        <ArtifactKindIcon kind={artifact.kind} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[13px] text-foreground/90">{artifact.title}</span>
        <span className="truncate text-[11px] text-muted-foreground/70">
          {`${artifactKindLabel(artifact.kind)} · v${artifact.version} · ${formatRelativeTimeLabel(new Date(artifact.updatedAt).toISOString())}`}
        </span>
      </span>
      <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground/40 group-hover:text-muted-foreground" />
    </button>
  );
}

/** The folder's artifacts, newest first — whichever of its threads made them. */
export function ArtifactsListPanel({
  cwd,
  threadRef,
}: {
  readonly cwd: string | null;
  readonly threadRef: ScopedThreadRef | null;
}) {
  const { artifacts, loading, error } = useFolderArtifacts(cwd, threadRef?.environmentId ?? null);
  const open = useCallback(
    (artifact: Artifact) => {
      if (threadRef) useRightPanelStore.getState().openArtifact(threadRef, artifact);
    },
    [threadRef],
  );

  if (loading) return <PanelLoading />;
  if (error) return <PanelNote>{`Could not list this folder's artifacts: ${error}`}</PanelNote>;
  if (artifacts.length === 0) {
    return (
      <PanelNote>
        No artifacts in this folder yet. Ask the agent for a page, a document, a diagram or a piece of code to keep, and it
        appears here.
      </PanelNote>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
      <div className="surface-subheader px-3 text-[11px] text-muted-foreground" data-surface-subheader>
        {artifacts.length === 1 ? "1 artifact" : `${artifacts.length} artifacts`}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-1.5">
        {[...artifacts].reverse().map((artifact) => (
          <ArtifactRow artifact={artifact} key={artifact.id} onOpen={open} />
        ))}
      </div>
    </div>
  );
}
