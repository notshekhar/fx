/**
 * An `artifact_create` / `artifact_update` call in the transcript: no tool
 * line, just the artifact — a live thumbnail of it over a footer with its
 * title, kind and version. The whole card opens it in the right panel, where
 * it can be used; the thumbnail only shows it.
 *
 * The preview follows the artifact live, so every card for one artifact shows
 * its latest version — oren keeps only the latest content.
 */
import { createContext, use, useCallback, type ReactNode } from "react";
import type { ScopedThreadRef } from "@loop/contracts";
import { LoaderCircleIcon, PanelRightOpenIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import { useRightPanelStore } from "~/rightPanelStore";
import { useArtifact, type Artifact, type ArtifactKind } from "../../loop/artifacts";
import { ArtifactContent } from "./ArtifactContent";
import { ArtifactKindIcon, artifactKindLabel } from "./artifactKind";
import type { ArtifactToolCard } from "./artifactToolCard";

/**
 * Which thread's right panel a card opens into.
 *
 * Provided by the chat view rather than read from the route: a thread still
 * on its draft route has no thread in the URL, yet its panel is keyed by the
 * thread all the same.
 */
export const ArtifactThreadContext = createContext<ScopedThreadRef | null>(null);

/** The thumbnail's height in the chat, and how small the artifact is drawn inside it. */
const PREVIEW_HEIGHT_PX = 208;
const PREVIEW_ZOOM = 0.62;

/** Kinds that fill their frame edge to edge; the rest fade out at the bottom like a page cut off. */
const FILLS_FRAME: ReadonlySet<ArtifactKind> = new Set(["html", "svg"]);

const CARD_CLASS =
  "group/artifact my-1 flex w-full max-w-[560px] flex-col overflow-hidden rounded-xl border border-border/70 bg-card text-left shadow-xs transition-colors dark:border-white/8";

function PreviewFrame({ kind, children }: { readonly kind: ArtifactKind | null; readonly children: ReactNode }) {
  return (
    <div className="relative overflow-hidden bg-muted/25" style={{ height: PREVIEW_HEIGHT_PX }}>
      {/* Drawn at full size and zoomed down, so the thumbnail is the artifact's real layout, not a reflow of it. */}
      <div
        aria-hidden
        className="pointer-events-none flex select-none flex-col"
        style={{ zoom: PREVIEW_ZOOM, height: PREVIEW_HEIGHT_PX / PREVIEW_ZOOM }}
      >
        {children}
      </div>
      {kind && FILLS_FRAME.has(kind) ? null : (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-linear-to-t from-card to-transparent" />
      )}
    </div>
  );
}

function Footer(props: {
  readonly kind: ArtifactKind | null;
  readonly title: string;
  readonly detail: string;
  readonly action: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5 border-border/60 border-t px-3 py-2">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted/70 text-muted-foreground transition-colors group-hover/artifact:text-foreground">
        <ArtifactKindIcon kind={props.kind} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium text-[13px] text-foreground/90">{props.title}</span>
        <span className="truncate text-[11px] text-muted-foreground/80">{props.detail}</span>
      </span>
      {props.action}
    </div>
  );
}

function PreviewBody(props: {
  readonly artifact: Artifact | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly threadRef: ScopedThreadRef | null;
}) {
  if (props.artifact) return <ArtifactContent artifact={props.artifact} threadRef={props.threadRef} />;
  return (
    <div className="flex flex-1 items-center justify-center px-8 text-center text-xl text-muted-foreground">
      {props.loading ? <LoaderCircleIcon className="size-8 animate-spin" /> : (props.error ?? "This artifact is gone.")}
    </div>
  );
}

export function ArtifactCard({ card }: { readonly card: ArtifactToolCard }) {
  const threadRef = use(ArtifactThreadContext);
  const { artifact, loading, error } = useArtifact(card.id);
  const open = useCallback(() => {
    if (!threadRef) return;
    useRightPanelStore.getState().openArtifact(threadRef, card);
  }, [card, threadRef]);

  const kind = artifact?.kind ?? card.kind;
  const version = artifact?.version ?? card.version;
  const detail = [artifactKindLabel(kind), version === null ? null : `v${version}`].filter(Boolean).join(" · ");

  return (
    <button
      className={cn(
        CARD_CLASS,
        "cursor-pointer hover:border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 disabled:cursor-default",
      )}
      data-artifact-card={card.id}
      disabled={!threadRef}
      onClick={open}
      title={`Open ${card.title} beside the chat`}
      type="button"
    >
      <PreviewFrame kind={kind}>
        <PreviewBody artifact={artifact} error={error} loading={loading} threadRef={threadRef} />
      </PreviewFrame>
      <Footer
        action={
          <span className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] text-muted-foreground/80 transition-colors group-hover/artifact:bg-accent/60 group-hover/artifact:text-foreground">
            <PanelRightOpenIcon aria-hidden className="size-3.5" />
            Open
          </span>
        }
        detail={detail}
        kind={kind}
        title={artifact?.title ?? card.title}
      />
    </button>
  );
}

/** While the agent is still writing it: the same card, its thumbnail a placeholder. */
export function ArtifactPendingCard({ title, kind }: { readonly title: string; readonly kind: ArtifactKind | null }) {
  return (
    <div className={CARD_CLASS}>
      <div className="flex animate-pulse flex-col gap-2.5 bg-muted/25 px-6 py-7" style={{ height: PREVIEW_HEIGHT_PX }}>
        <span className="h-4 w-2/5 rounded bg-muted" />
        <span className="h-2.5 w-4/5 rounded bg-muted/80" />
        <span className="h-2.5 w-3/5 rounded bg-muted/80" />
        <span className="h-2.5 w-2/3 rounded bg-muted/80" />
      </div>
      <Footer action={null} detail={`Writing ${artifactKindLabel(kind).toLowerCase()}…`} kind={kind} title={title} />
    </div>
  );
}
