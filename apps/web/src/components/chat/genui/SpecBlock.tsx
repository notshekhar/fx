/**
 * A ```spec fence in a message, drawn as live UI with json-render's React
 * renderer — state, bindings, visibility, repeat, watchers and the built-in
 * actions all come from it, so the spec runs exactly as the agent wrote it.
 * While the reply streams the UI builds up line by line (specSource.ts).
 *
 * The UI never blocks anything and stays live in the thread. A button bound to
 * the submit action sends the UI's values as the person's next message
 * (packages/genui/src/submission.ts). A fence with no UI in it draws as the
 * code block it would otherwise have been.
 */
import type { UiAnimation } from "@oren/genui/animate";
import { formatUiSubmission, UI_SUBMIT_ACTION } from "@oren/genui/submission";
import type { Spec, StateStore } from "@json-render/core";
import {
  ActionProvider,
  Renderer,
  StateProvider,
  useActions,
  VisibilityProvider,
} from "@json-render/react";
import { memo, use, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";

import { GenUiScopeContext, GenUiSubmitContext } from "./genuiContext";
import { keptUi, seedNewState } from "./keptUi";
import { UI_REGISTRY } from "./registry";
import { readSpecSource } from "./specSource";
import { useUiMotion } from "./useUiMotion";

const EMPTY_STATE: Record<string, unknown> = {};

interface SpecBlockProps {
  /** The fence's text so far. */
  source: string;
  isStreaming: boolean;
  /** The markdown block the fence sits in, which tells two UIs of one message apart. */
  blockIndex: number;
  /** What to draw when the fence holds no UI: the plain code block. */
  fallback: ReactNode;
}

/**
 * Where the UI sits in the thread: its message, its block, and its first line.
 * Every part is fixed from the moment the UI first draws (a spec needs at
 * least two finished lines, and finished lines never change), so the key
 * holds still while the rest of the fence streams in.
 */
function uiKeyOf(scope: string | undefined, blockIndex: number, source: string): string {
  const end = source.indexOf("\n");
  const firstLine = (end < 0 ? source : source.slice(0, end)).trim();
  return `${scope ?? "unscoped"}:${blockIndex}:${firstLine}`;
}

export const SpecBlock = memo(function SpecBlock(props: SpecBlockProps) {
  const { source, isStreaming, blockIndex, fallback } = props;
  const scope = use(GenUiScopeContext);
  const reading = useMemo(() => readSpecSource(source, isStreaming), [source, isStreaming]);
  if (!reading.spec) return isStreaming ? <DrawingHint /> : fallback;
  return (
    <LiveSpec
      uiKey={uiKeyOf(scope, blockIndex, source)}
      spec={reading.spec}
      animation={reading.animation}
      title={reading.title}
      isStreaming={isStreaming}
    />
  );
});

function LiveSpec(props: {
  uiKey: string;
  spec: Spec;
  animation: UiAnimation | null;
  title: string;
  isStreaming: boolean;
}) {
  const { uiKey, spec, animation, title, isStreaming } = props;
  const state = spec.state ?? EMPTY_STATE;
  const ui = keptUi(uiKey, state);
  // Before paint, so state that arrived with this line shows with it.
  useLayoutEffect(() => seedNewState(ui, state), [ui, state]);
  useUiMotion(ui, animation);
  const handlers = useSubmitHandler(ui.store, title);
  return (
    <div className="my-3 min-w-0" data-oren-ui="">
      <StateProvider store={ui.store}>
        <VisibilityProvider>
          <ActionProvider handlers={handlers}>
            <Renderer spec={spec} registry={UI_REGISTRY} loading={isStreaming} />
            <ConfirmPrompt />
          </ActionProvider>
        </VisibilityProvider>
      </StateProvider>
      {isStreaming ? <DrawingHint /> : null}
    </div>
  );
}

/**
 * The submit action's handler. json-render's ActionProvider reads its
 * handlers once, at mount, so the one handler reaches the current sender and
 * title through a ref.
 */
function useSubmitHandler(store: StateStore, title: string) {
  const onSubmit = use(GenUiSubmitContext);
  const latest = useRef({ onSubmit, title });
  useLayoutEffect(() => {
    latest.current = { onSubmit, title };
  }, [onSubmit, title]);
  return useMemo(
    () => ({
      [UI_SUBMIT_ACTION]: (params: Record<string, unknown>) => {
        const { onSubmit: send, title: label } = latest.current;
        send?.(formatUiSubmission(label, { result: params?.result, state: store.getSnapshot() }));
      },
    }),
    [store],
  );
}

function DrawingHint() {
  return <div className="animate-pulse py-1 text-xs text-muted-foreground">drawing…</div>;
}

/**
 * An action the spec marked `confirm`, asked in place under the UI rather
 * than in a modal over the whole app — the question belongs to this UI.
 */
function ConfirmPrompt() {
  const { pendingConfirmation, confirm, cancel } = useActions();
  const ask = pendingConfirmation?.action.confirm;
  if (!ask) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <div className="min-w-0">
        {ask.title ? <span className="font-medium text-foreground">{ask.title} </span> : null}
        <span className="text-muted-foreground">{ask.message}</span>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={confirm}
          className={
            ask.variant === "danger"
              ? "h-7 cursor-pointer rounded-md bg-destructive/10 px-3 font-medium text-destructive hover:bg-destructive/18"
              : "h-7 cursor-pointer rounded-md bg-primary px-3 font-medium text-primary-foreground hover:bg-primary/90"
          }
        >
          {ask.confirmLabel ?? "Confirm"}
        </button>
        <button
          type="button"
          onClick={cancel}
          className="h-7 cursor-pointer rounded-md px-3 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          {ask.cancelLabel ?? "Cancel"}
        </button>
      </div>
    </div>
  );
}
