/**
 * oren's own MCP server in Settings → MCP servers: on by default, nothing to
 * configure, so the card says what it gives every agent, lists its tools on
 * request, and has the switch that turns it off. Like any server, the change
 * reaches threads the next time they open a session.
 */
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";

import { useBuiltinMcpServer } from "../../loop/mcp";
import { OrenMark } from "../icons/OrenMark";
import { Switch } from "../ui/switch";
import { reportSettingsError } from "./settingsErrors";

export function BuiltinMcpServerCard() {
  const { server, setEnabled } = useBuiltinMcpServer();
  const [open, setOpen] = useState(false);
  if (!server) return null;
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;

  return (
    <div className="flex items-start gap-3 rounded-xl px-3 py-3 sm:px-4" data-mcp-server={server.name}>
      {/* The same 32px slot as every other server's mark, so the rows line up. */}
      <OrenMark className="size-8 shrink-0" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex min-h-5 items-center gap-2">
          <h3 className="truncate font-mono text-sm font-medium text-foreground">{server.name}</h3>
          <span className="text-xs text-muted-foreground/80">Built in</span>
        </div>
        <p className="text-[12.5px] leading-[1.45] text-muted-foreground">
          Every agent gets it: live UI in replies, artifacts, subthreads, your databases, and oren's own settings.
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
      <Switch
        aria-label={`Use ${server.name}`}
        className="ms-1.5 mt-0.5 shrink-0"
        checked={server.enabled}
        onCheckedChange={(checked) =>
          void setEnabled(Boolean(checked)).catch((cause: unknown) => reportSettingsError(`Couldn't change ${server.name}`, cause))
        }
      />
    </div>
  );
}

/** A tool's description is written for the agent; the card shows its first sentence. */
function firstSentence(text: string): string {
  const end = text.search(/[.:](\s|$)/);
  return end === -1 ? text : text.slice(0, end + 1);
}
