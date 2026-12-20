/** The logs drawer under the device: its system log, newest at the bottom, with a filter. */
import { Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { useDeviceLogs } from "~/loop/devices";

export function DeviceLogs(props: { deviceId: string; onClose: () => void }) {
  const text = useDeviceLogs(props.deviceId, true);
  const [filter, setFilter] = useState("");
  const scroller = useRef<HTMLPreElement>(null);
  const shown = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return text;
    return text
      .split("\n")
      .filter((line) => line.toLowerCase().includes(needle))
      .join("\n");
  }, [filter, text]);

  // Follow the newest lines, unless the person scrolled up to read.
  const following = useRef(true);
  const onScroll = () => {
    const element = scroller.current;
    if (element) following.current = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
  };
  useEffect(() => {
    const element = scroller.current;
    if (element && following.current) element.scrollTop = element.scrollHeight;
  }, [shown]);

  return (
    <div className="flex h-[38%] min-h-32 shrink-0 flex-col border-t border-border/60 bg-card/40">
      <div className="flex h-8 shrink-0 items-center gap-2 px-3 text-xs">
        <span className="font-medium text-foreground/80">Logs</span>
        <label className="ml-2 flex h-6 min-w-0 flex-1 items-center gap-1.5 rounded-md bg-muted/50 px-2 text-muted-foreground focus-within:ring-1 focus-within:ring-ring">
          <Search className="size-3 shrink-0" />
          <input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Filter"
            className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>
        <Button variant="ghost" size="icon-xs" aria-label="Close logs" onClick={props.onClose}>
          <X />
        </Button>
      </div>
      <pre
        ref={scroller}
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-all px-3 pb-2 font-mono text-[11px] leading-relaxed text-muted-foreground"
      >
        {shown || "Reading the log…"}
      </pre>
    </div>
  );
}
