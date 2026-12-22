/**
 * loop's transcript protocol — see types.ts — shared by oren's core (which
 * folds every event into it and stores the result) and its renderer (which
 * folds the same events live). Runtime-import-free, imported from source.
 */
export * from "./types";
export { applyEvent, applyEvents, emptyTranscript, INTERRUPTED, MAX_SUBAGENT_STEPS } from "./reduce";
export { fromEntries } from "./history";
export { ReplayTimes, StepTimes, runElapsedMs, runEntryStart, type StoredStepTiming, type TimedStep } from "./run-times";
export { teamPartOf } from "./team";
export type { TeamEntryMeta } from "./team";
export { btwOf } from "./btw";
export { handoffData } from "./handoff";
export { CONTEXT_SCHEME, contextHref, contextLinkText, findContextLinks, parseContextHref } from "./context-links";
export type { ContextKind, ContextLink, ContextRef } from "./context-links";
