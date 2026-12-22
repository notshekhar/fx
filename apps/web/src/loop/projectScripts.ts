/**
 * A project's `oren.json` actions in the renderer: read through the desktop
 * (workspace/projectConfig.ts parses them, so there is one parser), and the
 * pieces the Run control needs — which one is primary, and its keybindings.
 */
import type { ResolvedKeybindingsConfig } from "@loop/contracts";
import { useEffect, useState } from "react";

import { compileResolvedKeybindingRule } from "./shared/keybindings";
import { hostOfEnvironment } from "./machineHost";
import type { ProjectScriptInfo } from "./transport";

export type { ProjectScriptInfo };

const NO_SCRIPTS: readonly ProjectScriptInfo[] = [];

/**
 * The project's scripts, re-read when the window regains focus: `oren.json` is
 * edited in an editor beside oren, and the menu should follow without a reload.
 */
export function useProjectScripts(cwd: string | null, environmentId: string | null): readonly ProjectScriptInfo[] {
  const [scripts, setScripts] = useState<readonly ProjectScriptInfo[]>(NO_SCRIPTS);
  useEffect(() => {
    setScripts(NO_SCRIPTS);
    const read = hostOfEnvironment(environmentId).filesystem()?.projectConfig;
    if (!cwd || !read) return;
    let live = true;
    const load = () =>
      read(cwd)
        .then((config) => live && setScripts(config.scripts))
        .catch(() => undefined);
    void load();
    window.addEventListener("focus", load);
    return () => {
      live = false;
      window.removeEventListener("focus", load);
    };
  }, [cwd, environmentId]);
  return scripts;
}

/** t3code's pick: the first action that is neither setup nor settle. */
export function primaryProjectScript(scripts: readonly ProjectScriptInfo[]): ProjectScriptInfo | null {
  return (
    scripts.find((script) => !script.runOnWorktreeCreate && !script.runOnSettle) ??
    scripts.find((script) => !script.runOnSettle) ??
    null
  );
}

export const scriptRunCommand = (id: string) => `script.${id}.run` as const;

/** Each script's own `keybinding`, compiled the way the app's defaults are. */
export function projectScriptKeybindings(scripts: readonly ProjectScriptInfo[]): ResolvedKeybindingsConfig {
  return scripts.flatMap((script) => {
    if (!script.keybinding) return [];
    const rule = compileResolvedKeybindingRule({ key: script.keybinding, command: scriptRunCommand(script.id) });
    return rule ? [rule] : [];
  });
}

/** `script.<id>.run` → the script it runs. */
export function scriptForCommand(
  scripts: readonly ProjectScriptInfo[],
  command: string | null,
): ProjectScriptInfo | null {
  return scripts.find((script) => command === scriptRunCommand(script.id)) ?? null;
}
