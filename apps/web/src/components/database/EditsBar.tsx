/** Changes waiting in a table tab: read the SQL, discard them or save them all. */
import { useState } from "react";

import { describeEdits, type TableSource } from "~/database/tableTabs";

import { reportSettingsError } from "../settings/settingsErrors";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Spinner } from "../ui/spinner";
import { modLabel } from "../workbench/shortcutLabel";

function SqlPreview({ source }: { source: TableSource }) {
  const [statements, setStatements] = useState<readonly string[]>([]);
  const load = () => {
    describeEdits(source)
      .then(setStatements)
      .catch((cause) => reportSettingsError("Couldn't show the SQL", cause));
  };
  return (
    <Popover onOpenChange={(open) => open && load()}>
      <PopoverTrigger render={<Button size="xs" variant="ghost" />}>Show SQL</PopoverTrigger>
      <PopoverPopup align="end" className="w-[30rem] max-w-[calc(100vw-2rem)]" side="top">
        <pre className="max-h-72 select-text overflow-auto whitespace-pre-wrap break-words font-mono text-[11.5px] leading-[1.6]">{statements.join("\n")}</pre>
      </PopoverPopup>
    </Popover>
  );
}

export function EditsBar({ count, saving, source, onSave, onDiscard }: { count: number; saving: boolean; source: TableSource; onSave: () => void; onDiscard: () => void }) {
  return (
    <div className="flex h-10 shrink-0 items-center gap-1.5 border-warning/30 border-t bg-warning/8 pr-2 pl-3 text-xs">
      <span className="size-1.5 shrink-0 rounded-full bg-warning" />
      <span className="truncate font-medium">{count === 1 ? "1 change" : `${count} changes`} not saved</span>
      <span className="flex-1" />
      <SqlPreview source={source} />
      <Button disabled={saving} size="xs" variant="ghost" onClick={onDiscard}>
        Discard
      </Button>
      <Button disabled={saving} size="xs" title={modLabel("S")} onClick={onSave}>
        {saving ? <Spinner className="size-3" /> : null}
        Save
      </Button>
    </div>
  );
}
