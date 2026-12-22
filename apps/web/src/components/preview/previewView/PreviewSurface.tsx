import type { ScopedThreadRef } from "@loop/contracts";
import { PreviewEmptyState } from "../PreviewEmptyState";
import { PreviewUnreachable } from "../PreviewUnreachable";
import { shouldShowPreviewEmptyState } from "../previewEmptyStateLogic";
import { BrowserSurfaceSlot } from "~/browser/BrowserSurfaceSlot";
import { ZoomIndicator } from "../ZoomIndicator";
import { AgentBrowserCursor } from "../AgentBrowserCursor";
import type { PreviewTab } from "./usePreviewTab";

interface PreviewSurfaceProps {
  threadRef: ScopedThreadRef;
  tab: PreviewTab;
  configuredUrls: ReadonlyArray<string> | undefined;
  visible: boolean;
  onOpenServerUrl: (url: string) => Promise<void>;
  onReload: () => void;
}

/** Everything under the chrome row: the page itself, or what stands in for it. */
export function PreviewSurface({
  threadRef,
  tab,
  configuredUrls,
  visible,
  onOpenServerUrl,
  onReload,
}: PreviewSurfaceProps) {
  const { runtimeTabId, snapshot, desktopOverlay, navStatus } = tab;
  const isUnreachable = navStatus._tag === "LoadFailed";
  const showEmptyState = shouldShowPreviewEmptyState(snapshot);
  const controller = desktopOverlay?.controller ?? "none";

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      {runtimeTabId && snapshot && !showEmptyState ? (
        <BrowserSurfaceSlot
          key={runtimeTabId}
          tabId={runtimeTabId}
          visible={visible && !isUnreachable}
          className="absolute inset-0 h-full w-full"
        />
      ) : null}
      {showEmptyState ? (
        <PreviewEmptyState
          environmentId={threadRef.environmentId}
          configuredUrls={configuredUrls}
          recentlySeenUrls={tab.recentlySeenUrls}
          onOpenUrl={(next) => void onOpenServerUrl(next)}
        />
      ) : null}
      {snapshot && desktopOverlay ? (
        <ZoomIndicator zoomFactor={desktopOverlay.zoomFactor} />
      ) : null}
      {runtimeTabId && desktopOverlay && !showEmptyState && !isUnreachable ? (
        <AgentBrowserCursor
          tabId={runtimeTabId}
          zoomFactor={desktopOverlay.zoomFactor}
          controller={controller}
        />
      ) : null}
      {controller !== "none" ? (
        <div className="pointer-events-none absolute left-3 top-3 z-40 rounded-full border border-border/70 bg-background/90 px-2.5 py-1 text-[11px] font-medium shadow-sm backdrop-blur">
          {controller === "agent" ? "Agent controlling browser" : "Human control"}
        </div>
      ) : null}
      {navStatus._tag === "LoadFailed" ? (
        <div className="absolute inset-0 z-10 bg-background">
          <PreviewUnreachable
            url={navStatus.url}
            code={navStatus.code}
            description={navStatus.description}
            onReload={onReload}
          />
        </div>
      ) : null}
    </div>
  );
}
