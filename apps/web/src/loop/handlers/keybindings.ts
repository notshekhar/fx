/** Settings → Keybindings, saved in oren core as changes to the defaults (shared/keybindingChanges.ts). */
import {
  AuthOrchestrationReadScope,
  EnvironmentAuthorizationError,
  type ResolvedKeybindingsConfig,
  type ServerRemoveKeybindingInput,
  type ServerUpsertKeybindingInput,
  type ServerUpsertKeybindingResult,
} from "@loop/contracts";
import * as Effect from "effect/Effect";

import {
  type KeybindingChanges,
  readKeybindingChanges,
  resolveKeybindings,
  withKeybinding,
  withoutKeybinding,
} from "../shared/keybindingChanges.ts";
import type { LoopHost } from "../transport.ts";

/** The shortcuts in force on `host`; the defaults when it can't say (an older oren). */
export async function loadKeybindings(host: LoopHost): Promise<ResolvedKeybindingsConfig> {
  return resolveKeybindings(readKeybindingChanges(await host.call("keybindings.get").catch(() => null)));
}

export const upsertKeybinding = (input: ServerUpsertKeybindingInput, host: LoopHost) =>
  changeKeybindings(host, (changes) => withKeybinding(changes, input));

export const removeKeybinding = (input: ServerRemoveKeybindingInput, host: LoopHost) =>
  changeKeybindings(host, (changes) => withoutKeybinding(changes, input));

const changeKeybindings = (host: LoopHost, change: (changes: KeybindingChanges) => KeybindingChanges) =>
  Effect.tryPromise({
    try: async (): Promise<ServerUpsertKeybindingResult> => {
      // Read here rather than caught: saving over changes that couldn't be read would drop them.
      const changes = change(readKeybindingChanges(await host.call("keybindings.get")));
      await host.call("keybindings.set", { changes });
      return { keybindings: resolveKeybindings(changes), issues: [] };
    },
    catch: (error) =>
      new EnvironmentAuthorizationError({
        message: error instanceof Error ? error.message : String(error),
        requiredScope: AuthOrchestrationReadScope,
      }),
  });
