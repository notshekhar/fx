import { useCallback, useState } from "react";
import type {
  KeybindingCommand,
  ServerRemoveKeybindingInput,
  ServerUpsertKeybindingInput,
} from "@loop/contracts";
import { isAtomCommandInterrupted } from "@loop/runtime/state/runtime";
import { serverEnvironment } from "../../../state/server";
import { usePrimaryEnvironment } from "../../../state/environments";
import type { KeybindingRow } from "../KeybindingsSettings.logic";
import { useAtomCommand } from "../../../state/use-atom-command";
import { showKeybindingsError } from "./keybindingsError";

export function rowKeybindingTarget(row: KeybindingRow): ServerRemoveKeybindingInput {
  return {
    command: row.command,
    key: row.key,
    ...(row.when.trim().length > 0 ? { when: row.when } : {}),
  };
}

/** Saving, removing and resetting a binding, and which command is on its way to the server. */
export function useKeybindingEdits({ onSaved }: { readonly onSaved: () => void }) {
  const primaryEnvironment = usePrimaryEnvironment();
  const upsertKeybinding = useAtomCommand(serverEnvironment.upsertKeybinding, {
    reportFailure: false,
  });
  const removeKeybindingMutation = useAtomCommand(serverEnvironment.removeKeybinding, {
    reportFailure: false,
  });
  const [savingCommand, setSavingCommand] = useState<KeybindingCommand | null>(null);

  const saveKeybinding = useCallback(
    (input: ServerUpsertKeybindingInput) => {
      if (!primaryEnvironment) return;
      setSavingCommand(input.command);
      const payload: ServerUpsertKeybindingInput = {
        command: input.command,
        key: input.key.trim(),
        ...(input.when?.trim() ? { when: input.when.trim() } : {}),
        ...(input.replace ? { replace: input.replace } : {}),
      };
      void (async () => {
        const result = await upsertKeybinding({
          environmentId: primaryEnvironment.environmentId,
          input: payload,
        });
        setSavingCommand(null);
        if (result._tag === "Success") {
          onSaved();
          return;
        }
        if (!isAtomCommandInterrupted(result)) {
          showKeybindingsError(
            "Unable to save keybinding",
            result,
            "The keybinding was not saved.",
          );
        }
      })();
    },
    [onSaved, primaryEnvironment, upsertKeybinding],
  );

  const removeKeybinding = useCallback(
    (row: KeybindingRow) => {
      if (!primaryEnvironment) return;
      setSavingCommand(row.command);
      void (async () => {
        const result = await removeKeybindingMutation({
          environmentId: primaryEnvironment.environmentId,
          input: rowKeybindingTarget(row),
        });
        setSavingCommand(null);
        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
          showKeybindingsError(
            "Unable to remove keybinding",
            result,
            "The keybinding was not removed.",
          );
        }
      })();
    },
    [primaryEnvironment, removeKeybindingMutation],
  );

  const resetKeybinding = useCallback(
    (row: KeybindingRow) => {
      if (!row.defaultKey) return;
      saveKeybinding({
        command: row.command,
        key: row.defaultKey,
        when: row.defaultWhen.trim().length > 0 ? row.defaultWhen : undefined,
        replace: rowKeybindingTarget(row),
      });
    },
    [saveKeybinding],
  );

  return { savingCommand, saveKeybinding, removeKeybinding, resetKeybinding };
}
