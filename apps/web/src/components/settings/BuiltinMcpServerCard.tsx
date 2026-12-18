/**
 * fx's own MCP server in Settings → MCP servers: always on, nothing to
 * configure, so the card only says what it gives every agent and lists its
 * tools on request.
 */
import { ChevronDownIcon, ChevronRightIcon, SparklesIcon } from "lucide-react";
import { useState } from "react";

import { useBuiltinMcpServer } from "../../loop/mcp";

export function BuiltinMcpServerCard() {
  const server = useBuiltinMcpServer();
  const [open, setOpen] = useState(false);
  if (!server) return null;
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;

  return (
    <div className="flex items-start gap-3 rounded-xl px-3 py-3 sm:px-4" data-mcp-server={server.name}>
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
        <SparklesIcon className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex min-h-5 items-center gap-2">
          <h3 className="truncate font-mono text-sm font-medium text-foreground">{server.name}</h3>
          <span className="text-xs text-muted-foreground/70">Built in</span>
          <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
            <span className="size-1.5 rounded-full bg-current" />
            Always on
          </span>
        </div>
        <p className="text-[12.5px] leading-[1.45] text-muted-foreground">
          Every agent gets it: live UI in replies, artifacts, subthreads, and fx's own settings.
        </p>
        <button
          type="button"
          className="-ms-1 inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <Chevron className="size-3" />
          {server.tools.length} tools
        </button>
        {open ? (
          <ul className="mt-1 space-y-1.5 border-s border-border/70 ps-3">
            {server.tools.map((tool) => (
              <li key={tool.name} className="text-[12px] leading-[1.4]">
                <span className="font-mono text-foreground/85">{tool.name}</span>
                <span className="text-muted-foreground"> — {firstSentence(tool.description)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

/** A tool's description is written for the agent; the card shows its first sentence. */
function firstSentence(text: string): string {
  const end = text.search(/[.:](\s|$)/);
  return end === -1 ? text : text.slice(0, end + 1);
}
