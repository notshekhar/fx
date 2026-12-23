/** Two panes one above the other, with a line between them to drag. */
import { type PointerEvent, type ReactNode, useRef, useState } from "react";

const MIN_SHARE = 0.15;
const MAX_SHARE = 0.85;

export function SplitPane({ top, bottom, topShare }: { top: ReactNode; bottom: ReactNode | null; topShare: number }) {
  const [share, setShare] = useState(topShare);
  const root = useRef<HTMLDivElement>(null);
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { top: start, height } = root.current!.getBoundingClientRect();
    setShare(Math.min(MAX_SHARE, Math.max(MIN_SHARE, (event.clientY - start) / height)));
  };
  return (
    <div ref={root} className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-col" style={bottom ? { flex: `0 0 ${share * 100}%` } : { flex: "1 1 0" }}>
        {top}
      </div>
      {bottom ? (
        <>
          <div
            aria-orientation="horizontal"
            className="group relative z-20 h-px shrink-0 cursor-row-resize bg-border/70 before:absolute before:inset-x-0 before:-top-1 before:h-2.5"
            role="separator"
            onPointerDown={(event) => {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={drag}
          >
            <span aria-hidden className="absolute inset-x-0 -top-px h-[3px] opacity-0 transition-opacity group-hover:bg-primary/50 group-hover:opacity-100" />
          </div>
          <div className="flex min-h-0 flex-1 flex-col">{bottom}</div>
        </>
      ) : null}
    </div>
  );
}
