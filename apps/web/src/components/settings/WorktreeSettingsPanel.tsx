/**
 * Settings → Worktrees (t3code's worktrees settings): where "New worktree"
 * threads get their folders, what their branches are called, and cleaning
 * up the ones that are done with — archived, or merged into the default
 * branch. A worktree with uncommitted work is only deleted after a confirm.
 */
import { FolderGit2Icon, Trash2Icon } from "lucide-react";
import { useEffect, useState } from "react";

import { currentMachineId } from "../../loop/currentMachine";
import { onMachine } from "../../loop/machines";
import { useWorktreeSettings, type WorktreeCleanupCandidate } from "../../loop/worktrees";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { reportSettingsError } from "./settingsErrors";
import { SettingsPageContainer, SettingsRow, SettingsSection } from "./settingsLayout";

/** A text setting saved when the field loses focus, not on every keystroke. */
function TextSetting({ value, placeholder, onSave }: { value: string; placeholder: string; onSave: (value: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <Input
      className="w-full sm:w-72"
      value={draft}
      placeholder={placeholder}
      onChange={(event) => setDraft(event.currentTarget.value)}
      onBlur={() => {
        if (draft !== value) onSave(draft);
      }}
    />
  );
}

function CandidateRow({ candidate }: { candidate: WorktreeCleanupCandidate }) {
  return (
    <div className="flex items-start gap-3 rounded-xl px-3 py-2.5 sm:px-4">
      <FolderGit2Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-mono text-[12px] text-foreground" title={candidate.path}>
          {candidate.path}
        </p>
        <p className="text-xs text-muted-foreground">
          {candidate.branch ?? "no branch"} · {candidate.reason === "archived" ? "every thread archived" : "branch merged"}
          {candidate.dirty ? <span className="text-warning"> · uncommitted changes</span> : null}
        </p>
      </div>
    </div>
  );
}

function CleanupSection({
  candidates,
  cleanup,
}: {
  candidates: readonly WorktreeCleanupCandidate[] | null;
  cleanup: ReturnType<typeof useWorktreeSettings>["cleanup"];
}) {
  const [busy, setBusy] = useState(false);
  const [confirmDirty, setConfirmDirty] = useState<readonly string[]>([]);
  const run = async (paths: readonly string[], force: boolean) => {
    setBusy(true);
    try {
      const outcome = await cleanup(paths, force);
      setConfirmDirty(outcome.keptDirty);
      if (outcome.failed.length > 0) reportSettingsError("Some worktrees could not be deleted", outcome.failed[0]!.error);
    } catch (cause) {
      reportSettingsError("Couldn't clean up worktrees", cause);
    } finally {
      setBusy(false);
    }
  };
  const all = candidates ?? [];

  return (
    <SettingsSection
      title="Done with"
      icon={<Trash2Icon className="size-3.5" />}
      headerAction={
        <Button size="xs" variant="outline" disabled={busy || all.length === 0} onClick={() => void run(all.map((c) => c.path), false)}>
          {busy ? <Spinner className="size-3" /> : null}
          Delete now
        </Button>
      }
    >
      {candidates === null ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">Looking for worktrees…</p>
      ) : all.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">No worktree is done with. Archived or merged threads' worktrees show here.</p>
      ) : (
        all.map((candidate) => <CandidateRow key={candidate.path} candidate={candidate} />)
      )}
      <AlertDialog open={confirmDirty.length > 0} onOpenChange={(open) => !open && setConfirmDirty([])}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete worktrees with uncommitted changes{onMachine(currentMachineId())}?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmDirty.length === 1 ? "One worktree has" : `${confirmDirty.length} worktrees have`} work that isn't
              committed. Deleting loses it; the branches are kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>Keep them</AlertDialogClose>
            <Button variant="destructive" disabled={busy} onClick={() => void run(confirmDirty, true)}>
              Delete anyway
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </SettingsSection>
  );
}

export function WorktreeSettingsPanel() {
  const { settings, candidates, save, cleanup } = useWorktreeSettings();
  const change = (changes: Parameters<typeof save>[0]) =>
    void save(changes).catch((cause: unknown) => reportSettingsError("Couldn't save the worktree setting", cause));

  return (
    <SettingsPageContainer>
      <SettingsSection title="Worktrees" icon={<FolderGit2Icon className="size-3.5" />}>
        <SettingsRow
          title="Location"
          description="Where New worktree threads get their folders: <location>/<project>/<branch>. Empty means ~/.oren/worktrees."
          control={settings ? <TextSetting value={settings.root} placeholder="~/.oren/worktrees" onSave={(root) => change({ root })} /> : null}
        />
        <SettingsRow
          title="Branch prefix"
          description="New worktree branches are named <prefix>/<id>. Leave empty for no prefix."
          control={
            settings ? <TextSetting value={settings.branchPrefix} placeholder="no prefix" onSave={(branchPrefix) => change({ branchPrefix })} /> : null
          }
        />
        <SettingsRow
          title="Delete worktree when a thread is archived"
          description="When the last thread working in a worktree is archived, delete the worktree. One with uncommitted changes is always kept."
          control={
            <Switch
              aria-label="Delete worktree when a thread is archived"
              checked={settings?.deleteOnArchive ?? true}
              disabled={!settings}
              onCheckedChange={(checked) => change({ deleteOnArchive: Boolean(checked) })}
            />
          }
        />
      </SettingsSection>
      <CleanupSection candidates={candidates} cleanup={cleanup} />
    </SettingsPageContainer>
  );
}
