/**
 * The frame of a top-level destination (Pull requests, Usage): it opens in
 * the main body with the sidebar still on screen, under the same header the
 * rest of the app uses — a plain topbar in the browser, and a taller
 * draggable strip in the desktop shell, where this row IS the titlebar.
 */
import type { ReactNode } from "react";

import { SidebarInset } from "./ui/sidebar";
// `ownsWindowChrome`, not `isElectron`: a drag region asks whether the app
// draws its own titlebar, and `isElectron` is false inside loop's shell (env.ts).
import { ownsWindowChrome } from "../env";
import { cn } from "~/lib/utils";
import { COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS } from "~/workspaceTitlebar";

function TitleBar({ title }: { title: string }) {
  if (ownsWindowChrome) {
    return (
      <div
        className={cn(
          "drag-region flex h-[52px] shrink-0 items-center px-5 transition-[padding-left] duration-200 ease-linear motion-reduce:transition-none wco:h-[env(titlebar-area-height)] wco:pr-[calc(100vw-env(titlebar-area-width)-env(titlebar-area-x)+1em)]",
          COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS,
        )}
      >
        <span className="text-xs font-medium tracking-wide text-muted-foreground/70">{title}</span>
      </div>
    );
  }
  return (
    <header
      className={cn(
        "workspace-topbar px-3 transition-[padding-left] duration-200 ease-linear motion-reduce:transition-none sm:px-5",
        COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS,
      )}
    >
      <div className="flex w-full items-center gap-2">
        <span className="text-sm font-medium text-foreground">{title}</span>
      </div>
    </header>
  );
}

export function TopLevelPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none bg-background text-foreground isolate">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background text-foreground">
        <TitleBar title={title} />
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
      </div>
    </SidebarInset>
  );
}
