import { useCallback } from "react";
import { useAtomValue } from "@effect/atom-react";
import { isAtomCommandInterrupted } from "@loop/runtime/state/runtime";
import { useOpenInPreferredEditor } from "../../../editorPreferences";
import {
  primaryServerAvailableEditorsAtom,
  primaryServerKeybindingsConfigPathAtom,
} from "../../../state/server";
import { usePrimaryEnvironment } from "../../../state/environments";
import { showKeybindingsError } from "./keybindingsError";

/** Opens keybindings.json in the preferred editor. */
export function useKeybindingsFile() {
  const keybindingsConfigPath = useAtomValue(primaryServerKeybindingsConfigPathAtom);
  const availableEditors = useAtomValue(primaryServerAvailableEditorsAtom);
  const primaryEnvironment = usePrimaryEnvironment();
  const openInPreferredEditor = useOpenInPreferredEditor(
    primaryEnvironment?.environmentId ?? null,
    availableEditors,
  );

  const openKeybindingsFile = useCallback(() => {
    if (!keybindingsConfigPath) return;
    void (async () => {
      const result = await openInPreferredEditor(keybindingsConfigPath);
      if (result._tag === "Success" || isAtomCommandInterrupted(result)) {
        return;
      }
      showKeybindingsError(
        "Unable to open keybindings file",
        result,
        "The keybindings file was not opened.",
      );
    })();
  }, [keybindingsConfigPath, openInPreferredEditor]);
  return { openKeybindingsFile, canOpenKeybindingsFile: Boolean(keybindingsConfigPath) };
}
