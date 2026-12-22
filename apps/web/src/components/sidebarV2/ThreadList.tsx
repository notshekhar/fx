import { autoAnimate } from "@formkit/auto-animate";
import { threadWokeAt } from "@loop/runtime/state/thread-settled";
import type { EnvironmentThreadShell } from "@loop/runtime/state/models";
import type { ReactNode } from "react";
import { snoozeWakeLabel } from "../Sidebar.snooze";
import { SessionListEnd } from "../loop/SessionListEnd";
import { TooltipProvider } from "../ui/tooltip";
import { threadKeyOf, threadProjectKey } from "./threadKeys";
import { type ServerConfigs, threadSupports } from "./threadCapabilities";
import type { ThreadRowProps } from "./threadRowProps";
import { SidebarV2Row } from "./ThreadRow";
import type { ThreadLookups } from "./useSidebarProjects";
import { useSettledTail } from "./useSettledTail";
import { useSnoozedShelf } from "./useSnoozedShelf";
import { useJumpHints } from "./useJumpHints";
import type { ThreadRename } from "./useThreadRename";
import type { ParkThreads } from "./useParkThreads";
import { ShelfHeader } from "./ShelfHeader";

/** What every row of the list shares. */
interface ThreadRowContext {
  serverConfigs: ServerConfigs;
  lookups: ThreadLookups;
  /** The clock the sections were split with, so a row's wake pill agrees with its place. */
  snoozeNow: string;
  routeThreadKey: string | null;
  primaryEnvironmentId: string | null;
  jumpHints: ReturnType<typeof useJumpHints>;
  rename: ThreadRename;
  park: ParkThreads;
  onThreadClick: ThreadRowProps["onThreadClick"];
  onThreadActivate: ThreadRowProps["onThreadActivate"];
  onContextMenu: ThreadRowProps["onContextMenu"];
  onChangeRequestState: ThreadRowProps["onChangeRequestState"];
}

type ThreadSection = "active" | "snoozed" | "settled";

// Snoozed rows wake; settled rows un-settle (explicit
// settles clear the override, auto-settled rows get
// pinned active); cards settle.
const SECTION_ACTIONS = {
  active: "settle",
  snoozed: "unsnooze",
  settled: "unsettle",
} as const;

function renderThreadRow(
  thread: EnvironmentThreadShell,
  section: ThreadSection,
  context: ThreadRowContext,
) {
  const { jumpHints, lookups, park, rename, routeThreadKey, serverConfigs } = context;
  const threadKey = threadKeyOf(thread);
  const projectKey = threadProjectKey(thread);
  // Settled and snoozed are the ONLY things that collapse a
  // row: every other thread is a full card. Density comes
  // from users (or the auto rules) actually parking work,
  // not from the sidebar second-guessing what still matters.
  const isCard = section === "active";
  const rowVariant = isCard ? "card" : "slim";
  return (
    <SidebarV2Row
      // Keyed per variant on purpose: when a thread settles,
      // the card fades out in place and the slim row fades
      // in at its settled position instead of one element
      // FLIP-sliding through every row in between (rows here
      // are translucent, so a crossing row reads as text
      // painted over text).
      key={`${threadKey}:${rowVariant}`}
      thread={thread}
      variant={rowVariant}
      variantAction={SECTION_ACTIONS[section]}
      settlementSupported={threadSupports(serverConfigs, thread, "threadSettlement")}
      snoozeSupported={threadSupports(serverConfigs, thread, "threadSnooze")}
      snoozeWakeLabelText={
        section === "snoozed" && thread.snoozedUntil != null
          ? snoozeWakeLabel(thread.snoozedUntil, { now: new Date().toISOString() })
          : null
      }
      // All sections: a woken thread can classify straight
      // into the settled tail (PR merged while snoozed), and
      // the wake signal must survive the trip. Still-snoozed
      // rows resolve to null on their own.
      wokeAt={threadWokeAt(thread, { now: context.snoozeNow })}
      isActive={routeThreadKey === threadKey}
      jumpLabel={
        jumpHints.showJumpHints ? (jumpHints.jumpLabelByKey.get(threadKey) ?? null) : null
      }
      currentEnvironmentId={context.primaryEnvironmentId}
      environmentLabel={lookups.environmentLabelById.get(thread.environmentId) ?? null}
      projectCwd={lookups.projectCwdByKey.get(projectKey) ?? null}
      projectTitle={lookups.projectDisplayNameByKey.get(projectKey) ?? null}
      providerEntryByInstanceId={lookups.providerEntryByInstanceId}
      onThreadClick={context.onThreadClick}
      onThreadActivate={context.onThreadActivate}
      onStartRename={rename.startThreadRename}
      onRenameTitleChange={rename.setRenamingTitle}
      onCommitRename={rename.commitThreadRename}
      onCancelRename={rename.cancelThreadRename}
      isRenaming={rename.renamingThreadKey === threadKey}
      renamingTitle={rename.renamingThreadKey === threadKey ? rename.renamingTitle : ""}
      onContextMenu={context.onContextMenu}
      onSettle={park.attemptSettle}
      onUnsettle={park.attemptUnsettle}
      onSnooze={park.attemptSnooze}
      onUnsnooze={park.attemptUnsnooze}
      onChangeRequestState={context.onChangeRequestState}
    />
  );
}

function attachListAutoAnimateRef(node: HTMLUListElement | null) {
  if (!node) return;
  autoAnimate(node, { duration: 150, easing: "ease-out" });
}

/** The regular list: active cards, then the snoozed shelf, then the settled tail. */
export function ThreadList(props: {
  rowContext: ThreadRowContext;
  activeThreads: readonly EnvironmentThreadShell[];
  snoozedThreads: readonly EnvironmentThreadShell[];
  settledThreads: readonly EnvironmentThreadShell[];
  snoozedShelf: ReturnType<typeof useSnoozedShelf>;
  settledTail: ReturnType<typeof useSettledTail>;
}) {
  "use no memo"; // A snoozed row's countdown reads the clock on every render.
  const { activeThreads, rowContext, settledTail, settledThreads, snoozedShelf, snoozedThreads } =
    props;
  const { hiddenSettledCount, renderedSettledThreads, sessionPaging } = settledTail;
  const items: ReactNode[] = activeThreads.map((thread) =>
    renderThreadRow(thread, "active", rowContext),
  );
  // Snoozed shelf: between the inbox and Settled — out of the
  // way, never gone. The header always renders while anything
  // is snoozed (the count is the whole footprint when
  // collapsed); rows only when expanded. Vanishes entirely at
  // count 0.
  if (snoozedThreads.length > 0) {
    items.push(
      <ShelfHeader
        key="snoozed-shelf-header"
        shelf="snoozed"
        title="Snoozed"
        count={snoozedThreads.length}
        expanded={snoozedShelf.snoozedShelfExpanded}
        onToggle={snoozedShelf.toggleSnoozedShelf}
      />,
    );
    for (const thread of snoozedShelf.visibleSnoozedThreads) {
      items.push(renderThreadRow(thread, "snoozed", rowContext));
    }
  }
  if (settledThreads.length > 0) {
    items.push(
      <ShelfHeader
        key="settled-shelf-header"
        shelf="settled"
        title="Settled"
        count={settledThreads.length}
        expanded={settledTail.settledShelfExpanded}
        onToggle={settledTail.toggleSettledShelf}
      />,
    );
  }
  for (const thread of renderedSettledThreads) {
    items.push(renderThreadRow(thread, "settled", rowContext));
  }
  return (
    <TooltipProvider key="sidebar-thread-tooltips-150" delay={150} closeDelay={0} timeout={400}>
      <ul ref={attachListAutoAnimateRef} role="list" className="flex flex-col gap-px">
        {items}
        {settledTail.settledShelfExpanded &&
        (hiddenSettledCount > 0 || sessionPaging.hasMore || sessionPaging.loading) ? (
          <li className="list-none">
            <SessionListEnd
              hidden={hiddenSettledCount}
              paging={sessionPaging}
              reveal={settledTail.showMoreSettled}
              shown={renderedSettledThreads.length + activeThreads.length}
            />
          </li>
        ) : null}
      </ul>
    </TooltipProvider>
  );
}
