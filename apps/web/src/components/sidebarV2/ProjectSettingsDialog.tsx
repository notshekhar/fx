import { CopyIcon, ServerIcon, Trash2Icon } from "lucide-react";
import { cn } from "~/lib/utils";
import { ZedFolder } from "../icons/zed";
import type {
  SidebarProjectGroupMember,
  SidebarProjectSnapshot,
} from "../../sidebarProjectGrouping";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { GroupingRuleSelect } from "./GroupingRuleSelect";
import type { ProjectSettingsActions } from "./useProjectSettings";

/** The project's entries: where each one lives and on which machine. */
function ProjectEntryList(props: {
  members: readonly SidebarProjectGroupMember[];
  onCopyPath: (path: string) => void;
}) {
  return (
    <div className="grid gap-1.5 text-base text-muted-foreground">
      {props.members.map((member) => (
        <div key={member.physicalProjectKey} className="flex min-w-0 items-center gap-3">
          <span className="flex min-w-0 items-center gap-1">
            <ZedFolder className="size-3.5 shrink-0 opacity-60" />
            <span className="min-w-0 truncate font-mono">{member.workspaceRoot}</span>
            <Button
              size="icon-xs"
              variant="ghost"
              className="size-4 shrink-0 rounded-sm"
              aria-label="Copy project path"
              title="Copy project path"
              onClick={() => props.onCopyPath(member.workspaceRoot)}
            >
              <CopyIcon className="size-3.5" />
            </Button>
          </span>
          <span className="flex min-w-0 shrink-0 items-center gap-1">
            <ServerIcon className="size-3.5 shrink-0 opacity-60" />
            <span className="min-w-0 truncate">
              {member.environmentLabel ?? "Current environment"}
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}

/** One entry's name and grouping rule. */
function ProjectEntrySettings(
  props: ProjectSettingsActions & {
    member: SidebarProjectGroupMember;
    /** Absent when this is the only entry: the footer removes it then. */
    onRemove: (() => void) | null;
  },
) {
  const { member } = props;
  return (
    <section className="grid min-w-0 gap-5 px-6 pb-5 pt-2 sm:gap-4 sm:pb-4 sm:pt-2">
      <div className="grid gap-4 sm:grid-cols-2 sm:gap-3">
        <label className="grid min-w-0 gap-1.5">
          <span className="font-medium text-foreground">Project name</span>
          <Input
            key={`${member.physicalProjectKey}:${member.title}`}
            aria-label={`Project name in ${member.environmentLabel ?? "current environment"}`}
            defaultValue={member.title}
            onBlur={(event) => {
              void props.onRename(member, event.currentTarget.value);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
          />
        </label>
        <GroupingRuleSelect {...props} />
      </div>
      {props.onRemove ? (
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive-foreground hover:bg-destructive/8 hover:text-destructive-foreground"
            onClick={props.onRemove}
          >
            <Trash2Icon />
            Remove project
          </Button>
        </div>
      ) : null}
    </section>
  );
}

/** The last word for a grouped project: all of its entries at once. */
function RemoveEverywhere({ onRemove }: { onRemove: () => void }) {
  return (
    <div className="flex flex-col gap-3 border-t border-border/60 bg-muted/32 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-base font-medium text-foreground sm:text-sm">
          Remove this project everywhere
        </p>
        <p className="text-base text-pretty text-muted-foreground sm:text-sm">
          Deletes all grouped entries and their conversation history.
        </p>
      </div>
      <Button size="sm" variant="destructive-outline" className="shrink-0" onClick={onRemove}>
        <Trash2Icon />
        Remove all entries
      </Button>
    </div>
  );
}

/** Names, grouping and removal of a project's entries. */
export function ProjectSettingsDialog(
  props: ProjectSettingsActions & {
    target: SidebarProjectSnapshot | null;
    onClose: () => void;
    onCopyPath: (path: string) => void;
    onRemove: (
      projectGroup: SidebarProjectSnapshot,
      members: readonly SidebarProjectGroupMember[],
    ) => Promise<void>;
  },
) {
  const { onClose, onCopyPath, onRemove, target, ...actions } = props;
  const members = target?.memberProjects ?? [];
  const removeMembers = (removed: readonly SidebarProjectGroupMember[]) => {
    if (target === null) return;
    onClose();
    void onRemove(target, removed);
  };
  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup className="max-w-xl">
        <DialogHeader className="gap-3 pb-1!">
          <DialogTitle className="text-balance">Project settings</DialogTitle>
          <DialogDescription className="sr-only">
            Manage project names, grouping rules, and environments.
          </DialogDescription>
          <ProjectEntryList members={members} onCopyPath={onCopyPath} />
        </DialogHeader>
        <DialogPanel className="p-0">
          <div className="divide-y divide-border/60">
            {members.map((member) => (
              <ProjectEntrySettings
                key={member.physicalProjectKey}
                {...actions}
                member={member}
                onRemove={members.length > 1 ? () => removeMembers([member]) : null}
              />
            ))}
          </div>
          {members.length > 1 ? <RemoveEverywhere onRemove={() => removeMembers(members)} /> : null}
        </DialogPanel>
        <DialogFooter variant="bare" className={cn(members.length === 1 && "sm:justify-between")}>
          {members.length === 1 ? (
            <Button variant="destructive-outline" onClick={() => removeMembers(members)}>
              <Trash2Icon />
              Remove project
            </Button>
          ) : null}
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
