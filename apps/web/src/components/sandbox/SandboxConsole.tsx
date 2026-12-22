/**
 * What a sandbox run printed: stdout in the normal colour, stderr in the
 * error colour, and oren's own lines (how the run ended) muted. Follows the
 * output down while you are at the bottom, and stays put once you scroll up
 * to read something.
 */
import { useLayoutEffect, useRef } from "react";

import { cn } from "~/lib/utils";
import type { ConsoleEntry, ConsoleEntryKind } from "~/sandbox/scriptSandboxStore";

/** How close to the bottom counts as "at the bottom", in pixels. */
const FOLLOW_SLACK_PX = 24;

const ENTRY_CLASS: Record<ConsoleEntryKind, string> = {
  stdout: "text-foreground/90",
  stderr: "text-destructive",
  system: "mt-1 text-muted-foreground italic",
};

export function SandboxConsole(props: { entries: readonly ConsoleEntry[]; running: boolean }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const following = useRef(true);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (element && following.current) element.scrollTop = element.scrollHeight;
  }, [props.entries]);

  return (
    <div
      ref={scrollRef}
      onScroll={(event) => {
        const element = event.currentTarget;
        following.current =
          element.scrollHeight - element.scrollTop - element.clientHeight <= FOLLOW_SLACK_PX;
      }}
      className="min-h-0 flex-1 overflow-auto px-3 py-2 font-mono text-xs leading-relaxed"
    >
      {props.entries.length === 0 ? (
        <div className="text-muted-foreground">
          {props.running ? "Running…" : "Run the script to see its output here."}
        </div>
      ) : (
        props.entries.map((entry) => (
          <div key={entry.id} className={cn("whitespace-pre-wrap break-words", ENTRY_CLASS[entry.kind])}>
            {entry.text}
          </div>
        ))
      )}
    </div>
  );
}
