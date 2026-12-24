/** What can be opened in the right panel: as cards while it is empty, and in the menu behind its +. */
import { useAtomValue } from "@effect/atom-react";
import type { KeybindingCommand } from "@loop/contracts";
import { ArrowRightLeftIcon, Braces, DatabaseIcon, FileDiff, Files, Globe2, LayersIcon, type LucideIcon, Plus, Smartphone, TerminalSquare } from "lucide-react";
import type { ReactElement } from "react";

import { shortcutLabelForCommand } from "~/keybindings";
import { cn } from "~/lib/utils";
import { primaryServerKeybindingsAtom } from "~/state/server";

import { Menu, MenuItem, MenuPopup, MenuShortcut, MenuTrigger } from "./ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "./ui/tooltip";

export type AddableSurface = "browser" | "files" | "terminal" | "diff" | "artifacts" | "sandbox" | "device" | "database" | "api";

/** Opens each one; null for those that can't be opened here. */
export type SurfaceOpeners = Readonly<Record<AddableSurface, (() => void) | null>>;

interface SurfaceChoice {
  readonly kind: AddableSurface;
  readonly label: string;
  readonly description: string;
  readonly icon: LucideIcon;
  readonly command: KeybindingCommand;
  /** Why it can't be opened, for those that sometimes can't. */
  readonly disabledReason?: string;
}

export const SURFACE_CHOICES: readonly SurfaceChoice[] = [
  { kind: "browser", label: "Browser", description: "Open a local app or URL.", icon: Globe2, command: "preview.toggle", disabledReason: "Browser previews are only available in the desktop app." },
  { kind: "files", label: "Files", description: "Browse and read workspace files.", icon: Files, command: "rightPanel.files", disabledReason: "Files are only available when a project is open." },
  { kind: "terminal", label: "Terminal", description: "Start a shell in this project.", icon: TerminalSquare, command: "terminal.toggle", disabledReason: "Terminals need a project folder in the desktop app." },
  { kind: "diff", label: "Diff", description: "Review changes in this thread.", icon: FileDiff, command: "diff.toggle", disabledReason: "Diff is only available for a project in a Git repository." },
  { kind: "artifacts", label: "Artifacts", description: "Pages, documents and code the agent made.", icon: LayersIcon, command: "rightPanel.artifacts" },
  { kind: "sandbox", label: "Script Sandbox", description: "Write and run JavaScript or TypeScript.", icon: Braces, command: "rightPanel.sandbox", disabledReason: "The Script Sandbox needs a project folder in the desktop app." },
  { kind: "device", label: "Device", description: "Run an iOS Simulator or Android device.", icon: Smartphone, command: "rightPanel.device", disabledReason: "Devices are only available in the desktop app." },
  { kind: "database", label: "Database", description: "Browse tables, edit rows and run SQL.", icon: DatabaseIcon, command: "rightPanel.database" },
  { kind: "api", label: "API", description: "Send requests, test and mock APIs.", icon: ArrowRightLeftIcon, command: "rightPanel.api", disabledReason: "API collections are only available when a project is open." },
];

function WithDisabledReason({ reason, children }: { reason: string | undefined; children: ReactElement }) {
  if (!reason) return children;
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipPopup side="top">{reason}</TooltipPopup>
    </Tooltip>
  );
}

const CARD_CLASS =
  "flex min-h-28 w-full flex-col items-start rounded-lg border border-border/80 bg-card p-4 text-left dark:border-transparent dark:shadow-none dark:inset-ring-1 dark:inset-ring-white/5";

export function RightPanelEmptyState({ openers }: { openers: SurfaceOpeners }) {
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center p-6">
      <div className="w-full max-w-xl">
        <div className="mb-5 text-center">
          <h3 className="text-sm font-medium text-foreground">Open a surface</h3>
          <p className="mt-1 text-xs text-muted-foreground">Choose what to show in the right panel.</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {SURFACE_CHOICES.map(({ kind, label, description, icon: Icon, command, disabledReason }) => {
            const open = openers[kind];
            return (
              <WithDisabledReason key={kind} reason={open ? undefined : disabledReason}>
                <button
                  aria-disabled={open === null}
                  className={cn(CARD_CLASS, open ? "transition hover:border-border hover:bg-accent/60" : "cursor-not-allowed opacity-40")}
                  type="button"
                  onClick={open ?? undefined}
                >
                  <span className="mb-3 flex w-full items-start justify-between">
                    <Icon className="size-5" />
                    <kbd className="font-sans text-muted-foreground/70 text-xs tracking-widest">{shortcutLabelForCommand(keybindings, command)}</kbd>
                  </span>
                  <span className="text-sm font-medium">{label}</span>
                  <span className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</span>
                </button>
              </WithDisabledReason>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function AddSurfaceMenu({ openers }: { openers: SurfaceOpeners }) {
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  return (
    <Menu>
      <MenuTrigger
        aria-label="Add panel surface"
        className="relative inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <Plus className="size-4" />
      </MenuTrigger>
      <MenuPopup align="start" className="min-w-52" side="bottom" sideOffset={6}>
        {SURFACE_CHOICES.map(({ kind, label, icon: Icon, command, disabledReason }) => {
          const open = openers[kind];
          return (
            <WithDisabledReason key={kind} reason={open ? undefined : disabledReason}>
              <MenuItem className={open ? undefined : "data-disabled:pointer-events-auto"} disabled={open === null} onClick={open ?? undefined}>
                <Icon />
                {label}
                <MenuShortcut>{shortcutLabelForCommand(keybindings, command)}</MenuShortcut>
              </MenuItem>
            </WithDisabledReason>
          );
        })}
      </MenuPopup>
    </Menu>
  );
}
