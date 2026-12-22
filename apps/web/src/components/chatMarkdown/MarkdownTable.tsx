import { Maximize2Icon, Minimize2Icon } from "lucide-react";
import { useRef, useState, type ComponentProps } from "react";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { Button } from "../ui/button";
import { ScrollArea } from "../ui/scroll-area";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import {
  serializeTableElementToCsv,
  serializeTableElementToMarkdown,
} from "../../markdown-clipboard";
import {
  ChromeAction,
  CopiedIcon,
  readInitialWordWrapSetting,
  useCopyWithNotice,
} from "./blockChrome";

/** Holds each column at the widest it was, so expanding the cells does not move them. */
function pinColumnWidths(table: HTMLTableElement) {
  const rows = [...table.rows];
  const columnWidths = rows.reduce<number[]>((widths, row) => {
    [...row.cells].forEach((cell, columnIndex) => {
      widths[columnIndex] = Math.max(
        widths[columnIndex] ?? 0,
        cell.getBoundingClientRect().width,
      );
    });
    return widths;
  }, []);

  [...(table.tHead?.rows[0]?.cells ?? [])].forEach((cell, columnIndex) => {
    cell.style.minWidth = `${columnWidths[columnIndex] ?? cell.getBoundingClientRect().width}px`;
  });
}

export function MarkdownTable({ children, ...props }: ComponentProps<"table">) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const tableRef = useRef<HTMLTableElement | null>(null);
  const [expanded, setExpanded] = useState(readInitialWordWrapSetting);
  const { copied, copy } = useCopyWithNotice();

  function toggleExpanded() {
    const table = tableRef.current;
    if (!table) return;

    if (!expanded) {
      pinColumnWidths(table);
    }

    setExpanded((value) => !value);
  }

  const handleCopy = (format: "markdown" | "csv") => {
    const table = containerRef.current?.querySelector("table");
    if (!table) return;
    const text =
      format === "markdown"
        ? serializeTableElementToMarkdown(table)
        : serializeTableElementToCsv(table);
    copy(text, { operation: "copy-table", format });
  };

  return (
    <div
      ref={containerRef}
      className="chat-markdown-table-container"
      data-expanded={expanded ? "true" : "false"}
    >
      <ScrollArea
        chainVerticalScroll
        scrollFade
        hideScrollbars
        className="w-full max-w-full rounded-none"
      >
        <table ref={tableRef} {...props}>
          {children}
        </table>
      </ScrollArea>
      <div className="chat-markdown-table-footer select-none">
        <ChromeAction
          label={expanded ? "Collapse table cells" : "Expand table cells"}
          pressed={expanded}
          onClick={toggleExpanded}
        >
          {expanded ? <Minimize2Icon className="size-3" /> : <Maximize2Icon className="size-3" />}
        </ChromeAction>
        <TableCopyMenu copied={copied} onCopy={handleCopy} />
      </div>
    </div>
  );
}

function TableCopyMenu({
  copied,
  onCopy,
}: {
  copied: boolean;
  onCopy: (format: "markdown" | "csv") => void;
}) {
  const copyLabel = copied ? "Copied" : "Copy table";
  return (
    <Menu>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="chat-markdown-chrome-action"
                  aria-label={copyLabel}
                />
              }
            />
          }
        >
            <CopiedIcon copied={copied} />
        </TooltipTrigger>
        <TooltipPopup side="top">{copyLabel}</TooltipPopup>
      </Tooltip>
      <MenuPopup align="end">
        <MenuItem onClick={() => onCopy("markdown")}>Copy as Markdown</MenuItem>
        <MenuItem onClick={() => onCopy("csv")}>Copy as CSV</MenuItem>
      </MenuPopup>
    </Menu>
  );
}
