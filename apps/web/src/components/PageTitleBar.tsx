/**
 * The title bar every page in the main body shares: a thread, Settings,
 * Pull requests, Usage, the empty state. Pages used to copy its classes and
 * drifted — Usage and Pull requests ended up 52px tall with faint 12px text
 * under a 33px band — so the height, padding, drag region and title type now
 * live here only.
 *
 * In the desktop shell this row IS the window's title bar: `workspace-topbar`
 * keeps it level with the traffic lights at any zoom (index.css), and it is a
 * drag region whose buttons opt out.
 */
import type { CxOptions } from "class-variance-authority";
import type { ReactNode } from "react";

// `ownsWindowChrome`, not `isElectron`: a drag region asks whether the app
// draws its own titlebar, and `isElectron` is false inside loop's shell (env.ts).
import { ownsWindowChrome } from "../env";
import { cn } from "~/lib/utils";
import { MachineBadge } from "./machines/MachineBadge";
import { COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS } from "~/workspaceTitlebar";

/** The bar's classes, for a header that draws its own content (a thread's). */
export function pageTitleBarClassName(...extra: CxOptions): string {
  return cn(
    "workspace-topbar bg-background px-3 transition-[padding-left] duration-200 ease-linear motion-reduce:transition-none sm:px-5",
    ownsWindowChrome && "drag-region relative",
    COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS,
    ...extra,
  );
}

/** A page's title, with optional actions on the right. */
export function PageTitleBar({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <header className={pageTitleBarClassName()}>
      <div className="flex w-full min-w-0 items-center gap-2">
        <MachineBadge />
        <h1 className="truncate text-sm font-medium text-foreground">{title}</h1>
        {actions ? (
          <div className="ms-auto flex items-center gap-2 [-webkit-app-region:no-drag]">{actions}</div>
        ) : null}
      </div>
    </header>
  );
}
