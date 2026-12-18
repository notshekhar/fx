/**
 * A thread's error, as a snackbar: floated over the bottom of the canvas,
 * above the footer bar, so it never moves the conversation or the input.
 *
 * It goes by itself after a few seconds (or on ×). Hiding it only hides it —
 * the thread's error state stays as it was (the send logic reads it) — and an
 * error already shown for a thread is not shown again when the thread is
 * reopened.
 */
import { CircleAlertIcon, XIcon } from "lucide-react";
import { memo, useEffect, useState } from "react";

const SHOWN_FOR_MS = 7000;
const seen = new Set<string>();

export const ThreadErrorBanner = memo(function ThreadErrorBanner({
  error,
  threadKey,
  bottomInset,
}: {
  error: string | null;
  /** Which thread the error belongs to, so reopening it does not replay it. */
  threadKey: string;
  /** The footer bar's height: the snackbar sits just above it. */
  bottomInset: number;
}) {
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (!error) {
      setShown(null);
      return;
    }
    const key = `${threadKey}\u0000${error}`;
    if (seen.has(key)) return;
    seen.add(key);
    setShown(error);
    const timer = window.setTimeout(() => setShown(null), SHOWN_FOR_MS);
    return () => window.clearTimeout(timer);
  }, [error, threadKey]);

  if (!shown) return null;
  return (
    <div
      className="pointer-events-none absolute inset-x-0 z-40 flex justify-center px-4"
      style={{ bottom: bottomInset + 12 }}
    >
      <div
        role="alert"
        className="pointer-events-auto flex max-w-[min(36rem,100%)] items-start gap-2 rounded-lg border border-destructive/30 bg-popover px-3 py-2 text-[13px] text-popover-foreground shadow-lg"
      >
        <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-destructive" />
        <p className="line-clamp-4 min-w-0 whitespace-pre-wrap break-words">{shown}</p>
        <button
          type="button"
          aria-label="Dismiss error"
          className="-me-1 mt-0.5 shrink-0 rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
          onClick={() => setShown(null)}
        >
          <XIcon className="size-3.5" />
        </button>
      </div>
    </div>
  );
});
