/** Copying or saving every row on screen. */
import { DownloadIcon } from "lucide-react";

import { COPY_FORMATS, type CopiedRows } from "~/database/copyRows";

import { Button } from "../ui/button";
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { copyRows, type CopySource, saveRows } from "./gridCopy";

export function ExportMenu({ rowsOf, source }: { rowsOf: () => CopiedRows; source: CopySource }) {
  return (
    <Menu>
      <MenuTrigger
        aria-label="Export"
        render={<Button className="shrink-0 text-muted-foreground hover:text-foreground" size="icon-xs" title="Copy or save these rows" variant="ghost" />}
      >
        <DownloadIcon />
      </MenuTrigger>
      <MenuPopup align="end" className="min-w-44">
        <MenuGroup>
          <MenuGroupLabel>Copy as</MenuGroupLabel>
          {COPY_FORMATS.map(({ format, label }) => (
            <MenuItem key={format} onClick={() => void copyRows(rowsOf(), format, source)}>
              {label}
            </MenuItem>
          ))}
        </MenuGroup>
        <MenuSeparator />
        <MenuGroup>
          <MenuGroupLabel>Save as a file</MenuGroupLabel>
          {COPY_FORMATS.map(({ format, label }) => (
            <MenuItem key={format} onClick={() => saveRows(rowsOf(), format, source)}>
              {label}
            </MenuItem>
          ))}
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

/** The right-click menu's copy lines, over the selected cells. */
export function CopyMenuItems({ rowsOf, source }: { rowsOf: () => CopiedRows; source: CopySource }) {
  return COPY_FORMATS.map(({ format, label }) => (
    <MenuItem key={format} onClick={() => void copyRows(rowsOf(), format, source)}>
      Copy as {label}
    </MenuItem>
  ));
}
