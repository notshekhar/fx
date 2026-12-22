import {
  ChartColumnIcon,
  GitPullRequestIcon,
  HouseIcon,
  RefreshCwIcon,
  SearchIcon,
  ServerIcon,
  SettingsIcon,
  WorkflowIcon,
  type LucideIcon,
} from "lucide-react";
import { memo, useCallback } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";

import { openCommandPalette } from "../../commandPaletteBus";
import { cn } from "../../lib/utils";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useDesktopUpdateCheck } from "../useDesktopUpdateCheck";

/**
 * The shell's icon rail: the app's destinations as one slim column left of the
 * panel, the way Synara (and Codex) lay out their window.
 *
 * The panel beside it is whatever sidebar style the user picked, so the rail
 * carries only what every style shares — the places you go, not the list you
 * work from. Those rows used to sit in each panel's footer; on phones the rail
 * is not drawn and the footer keeps them (see SidebarChromeFooter).
 */
type RailDestination = "/" | "/pull-requests" | "/usage" | "/workflows" | "/machines" | "/settings";

type RailIconComponent = LucideIcon | ((props: { className?: string }) => React.JSX.Element);

/** Filled variants aligned to Lucide's 24×24 geometry so the active tab swaps cleanly without a box. */
function HouseFilledIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2h-4v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8H5a2 2 0 0 1-2-2z"
      />
    </svg>
  );
}

function GitPullRequestFilledIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={className}>
      <circle cx="6" cy="6" r="3.25" fill="currentColor" />
      <circle cx="18" cy="18" r="3.25" fill="currentColor" />
      <path d="M6 9v12" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path
        d="M13 6h3a2 2 0 0 1 2 2v7"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ChartColumnFilledIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={className}>
      <path
        d="M3 3v16a2 2 0 0 0 2 2h16"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="6.5" y="13" width="3" height="5.2" rx="1" fill="currentColor" />
      <rect x="11.5" y="4.5" width="3" height="13.7" rx="1" fill="currentColor" />
      <rect x="16.5" y="8.5" width="3" height="9.7" rx="1" fill="currentColor" />
    </svg>
  );
}

function SettingsFilledIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"
      />
    </svg>
  );
}

function RailButton({
  icon: Icon,
  activeIcon: ActiveIcon,
  label,
  active = false,
  busy = false,
  onClick,
}: {
  icon: LucideIcon;
  activeIcon?: RailIconComponent;
  label: string;
  active?: boolean;
  busy?: boolean;
  onClick: () => void;
}) {
  const FilledIcon = active && ActiveIcon ? ActiveIcon : null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            aria-current={active ? "page" : undefined}
            aria-label={label}
            className={cn(
              "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg outline-hidden ring-ring transition-colors hover:bg-[var(--app-rail-item-hover)] focus-visible:ring-2",
              active ? "text-foreground" : "text-muted-foreground/80 hover:text-foreground",
            )}
            disabled={busy}
            onClick={onClick}
            type="button"
          />
        }
      >
        {FilledIcon ? (
          <FilledIcon aria-hidden className={cn("size-[18px]", busy && "animate-spin")} />
        ) : (
          <Icon
            aria-hidden
            className={cn("size-[18px]", busy && "animate-spin")}
            strokeWidth={1.75}
          />
        )}
      </TooltipTrigger>
      <TooltipPopup side="right">{label}</TooltipPopup>
    </Tooltip>
  );
}

/** Desktop-only, like the footer row it replaces: a build that cannot update shows nothing. */
function RailCheckUpdatesButton() {
  const { available, busy, run } = useDesktopUpdateCheck();
  if (!available) return null;
  return (
    <RailButton
      busy={busy}
      icon={RefreshCwIcon}
      label={busy ? "Checking for updates…" : "Check for updates"}
      onClick={run}
    />
  );
}

export const AppRail = memo(function AppRail() {
  const navigate = useNavigate();
  const pathname = useLocation({ select: (location) => location.pathname });
  const go = useCallback((to: RailDestination) => void navigate({ to }), [navigate]);

  const onSettings = pathname === "/settings" || pathname.startsWith("/settings/");
  const onPullRequests = pathname === "/pull-requests";
  const onUsage = pathname === "/usage";
  const onWorkflows = pathname === "/workflows";
  const onMachines = pathname === "/machines";

  return (
    <nav
      aria-label="Primary"
      className="app-rail relative z-20 hidden w-(--app-rail-width) shrink-0 flex-col items-center gap-1.5 pt-[calc(var(--workspace-topbar-height)+0.375rem)] pb-2.5 md:flex"
    >
      <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-1.5">
        {/* Home is every thread surface — the panel decides which one. */}
        <RailButton
          active={!onSettings && !onPullRequests && !onUsage && !onWorkflows && !onMachines}
          activeIcon={HouseFilledIcon}
          icon={HouseIcon}
          label="Home"
          onClick={() => go("/")}
        />
        <RailButton icon={SearchIcon} label="Search" onClick={() => openCommandPalette()} />
        <RailButton
          active={onPullRequests}
          activeIcon={GitPullRequestFilledIcon}
          icon={GitPullRequestIcon}
          label="Pull requests"
          onClick={() => go("/pull-requests")}
        />
        <RailButton
          active={onUsage}
          activeIcon={ChartColumnFilledIcon}
          icon={ChartColumnIcon}
          label="Usage"
          onClick={() => go("/usage")}
        />
        <RailButton active={onWorkflows} icon={WorkflowIcon} label="Workflows" onClick={() => go("/workflows")} />
        <RailButton active={onMachines} icon={ServerIcon} label="Connected machines" onClick={() => go("/machines")} />
      </div>
      <div className="flex shrink-0 flex-col items-center gap-1.5">
        <RailCheckUpdatesButton />
        <RailButton
          active={onSettings}
          activeIcon={SettingsFilledIcon}
          icon={SettingsIcon}
          label="Settings"
          onClick={() => go("/settings")}
        />
      </div>
    </nav>
  );
});
