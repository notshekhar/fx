/**
 * The header's Run control for a project's `oren.json` actions, as t3code's
 * ProjectScriptsControl: the primary action as a button, every action in
 * the menu beside it, each one run in a new terminal tab. Hidden for a
 * project without an `oren.json`.
 */
import type { ScopedThreadRef } from "@loop/contracts";
import { BugIcon, ChevronDownIcon, FlaskConicalIcon, HammerIcon, ListChecksIcon, PlayIcon, WrenchIcon } from "lucide-react";
import { memo, useCallback, useEffect, useMemo } from "react";

import { resolveShortcutCommand, shortcutLabelForCommand } from "~/keybindings";
import {
  primaryProjectScript,
  type ProjectScriptInfo,
  projectScriptKeybindings,
  scriptForCommand,
  scriptRunCommand,
  useProjectScripts,
} from "~/loop/projectScripts";
import { useRunProjectScript } from "~/terminal/useRunProjectScript";
import { Button } from "../ui/button";
import { Group, GroupSeparator } from "../ui/group";
import { Menu, MenuGroupLabel, MenuItem, MenuPopup, MenuShortcut, MenuTrigger } from "../ui/menu";

export const ProjectScriptsControl = memo(function ProjectScriptsControl({
  threadRef,
  cwd,
}: {
  readonly threadRef: ScopedThreadRef | null;
  readonly cwd: string | null;
}) {
  const scripts = useProjectScripts(cwd, threadRef?.environmentId ?? null);
  const run = useRunProjectScript(threadRef, cwd);
  const keybindings = useMemo(() => projectScriptKeybindings(scripts), [scripts]);
  const runScript = useCallback((script: ProjectScriptInfo) => void run(script), [run]);
  useScriptShortcuts(scripts, keybindings, runScript);
  const primary = primaryProjectScript(scripts);
  if (!primary || !threadRef) return null;

  return (
    <Group aria-label="Project actions">
      <Button className="ps-[8.5px]" size="xs" variant="outline" onClick={() => runScript(primary)} title={`Run ${primary.name}`}>
        <ScriptIcon icon={primary.icon} />
        <span className="sr-only @3xl/header-actions:not-sr-only @3xl/header-actions:ml-0.5">{primary.name}</span>
      </Button>
      <GroupSeparator className="hidden @3xl/header-actions:block" />
      <Menu>
        <MenuTrigger render={<Button aria-label="Project actions" size="icon-xs" variant="outline" />}>
          <ChevronDownIcon aria-hidden="true" className="size-4" />
        </MenuTrigger>
        <MenuPopup align="end">
          <MenuGroupLabel>oren.json actions</MenuGroupLabel>
          {scripts.map((script) => (
            <MenuItem key={script.id} onClick={() => runScript(script)}>
              <ScriptIcon icon={script.icon} />
              {script.name}
              <ScriptShortcut keybindings={keybindings} script={script} />
            </MenuItem>
          ))}
        </MenuPopup>
      </Menu>
    </Group>
  );
});

function ScriptShortcut({
  keybindings,
  script,
}: {
  readonly keybindings: ReturnType<typeof projectScriptKeybindings>;
  readonly script: ProjectScriptInfo;
}) {
  const label = shortcutLabelForCommand(keybindings, scriptRunCommand(script.id));
  return label ? <MenuShortcut>{label}</MenuShortcut> : null;
}

/** Each script's own `keybinding` from oren.json, live while the thread is open. */
function useScriptShortcuts(
  scripts: readonly ProjectScriptInfo[],
  keybindings: ReturnType<typeof projectScriptKeybindings>,
  onRun: (script: ProjectScriptInfo) => void,
) {
  useEffect(() => {
    if (keybindings.length === 0) return;
    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const script = scriptForCommand(scripts, resolveShortcutCommand(event, keybindings));
      if (!script) return;
      event.preventDefault();
      event.stopPropagation();
      onRun(script);
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [keybindings, onRun, scripts]);
}

function ScriptIcon({ icon }: { readonly icon: ProjectScriptInfo["icon"] }) {
  const className = "size-3.5";
  if (icon === "test") return <FlaskConicalIcon className={className} />;
  if (icon === "lint") return <ListChecksIcon className={className} />;
  if (icon === "configure") return <WrenchIcon className={className} />;
  if (icon === "build") return <HammerIcon className={className} />;
  if (icon === "debug") return <BugIcon className={className} />;
  return <PlayIcon className={className} />;
}
