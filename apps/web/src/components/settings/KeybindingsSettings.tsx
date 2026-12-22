import { InfoIcon } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useAtomValue } from "@effect/atom-react";
import { isDesktopShell, isElectron } from "../../env";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { useKeybindingEdits } from "./keybindings/useKeybindingEdits";
import { useKeybindingSearch } from "./keybindings/useKeybindingSearch";
import { KeybindingsHeaderActions } from "./keybindings/KeybindingsHeaderActions";
import { KeybindingsTable } from "./keybindings/KeybindingsTable";
import { buildKeybindingCommandOptions, buildKeybindingRows } from "./KeybindingsSettings.logic";
import { SettingsPageContainer, SettingsSection } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

/** Shows while a browser hosts the app: never inside either desktop host. */
function BrowserShortcutsNote() {
  if (isElectron || isDesktopShell) return null;
  return (
    <div className="flex items-start gap-2 border-b border-warning/20 bg-warning/5 px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground sm:px-4">
      <InfoIcon className="mt-0.5 size-3.5 shrink-0 text-warning" />
      <p>
        Some shortcuts may be claimed by the browser before oren sees them. Use the desktop
        app for better keybinding support.
      </p>
    </div>
  );
}

export function KeybindingsSettingsPanel() {
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const search = useKeybindingSearch();
  const { query } = search;
  const [isAddingBinding, setIsAddingBinding] = useState(false);
  const rows = useMemo(() => buildKeybindingRows(keybindings, query), [keybindings, query]);
  const commandOptions = useMemo(() => buildKeybindingCommandOptions(keybindings), [keybindings]);
  const stopAdding = useCallback(() => setIsAddingBinding(false), []);
  const edits = useKeybindingEdits({ onSaved: stopAdding });

  return (
    <SettingsPageContainer className="max-w-5xl">
      <SettingsSection
        {...searchableSetting("keybindings")}
        headerAction={
          <KeybindingsHeaderActions
            search={search}
            bindingCount={rows.length + (isAddingBinding ? 1 : 0)}
            onAdd={() => setIsAddingBinding(true)}
          />
        }
      >
        <BrowserShortcutsNote />
        <KeybindingsTable
          rows={rows}
          commandOptions={commandOptions}
          edits={edits}
          isAddingBinding={isAddingBinding}
          onCancelAdding={stopAdding}
        />
      </SettingsSection>
    </SettingsPageContainer>
  );
}
