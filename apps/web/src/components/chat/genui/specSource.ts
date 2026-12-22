/**
 * The UI a ```spec fence describes, read from however much of it has
 * arrived. Each line is one RFC 6902 patch; they apply in order onto an empty
 * spec, so a fence that is still streaming draws everything its finished
 * lines describe.
 *
 * A line only parses once its closing brace has arrived — no prefix of a JSON
 * object is itself a JSON object — so the half-written last line of a
 * streaming fence is skipped by the same check that skips garbage, and is
 * applied as soon as it is whole.
 *
 * What is drawn is forgiving in the same way: an element whose type is not in
 * the catalog is left out, props and children that have not arrived are
 * empty, and json-render's auto-fix drops children that do not exist yet and
 * moves `on`/`visible`/`repeat`/`watch` out of props.
 */
import { checkUiAnimation, splitAnimation, type UiAnimation } from "@oren/genui/animate";
import { UI_COMPONENT_TYPES } from "@oren/genui/components";
import {
  applySpecStreamPatch,
  autoFixSpec,
  parseSpecStreamLine,
  type Spec,
  type UIElement,
} from "@json-render/core";

const KNOWN_TYPES: ReadonlySet<string> = new Set(UI_COMPONENT_TYPES);

/** What a submission is labelled with when the root has no title. */
const UNTITLED = "UI";

export interface SpecReading {
  /** The drawable spec, or null until its root element has arrived. */
  readonly spec: Spec | null;
  /** The spec's motion — only once the fence is complete, so a half-written block never plays. */
  readonly animation: UiAnimation | null;
  /** What a submission is labelled with: the root element's title. */
  readonly title: string;
}

/** Every patch line of `source` applied, in order, onto an empty spec. */
function applyLines(source: string): Record<string, unknown> {
  const raw: Record<string, unknown> = { root: "", elements: {}, state: {} };
  for (const line of source.split("\n")) {
    const patch = parseSpecStreamLine(line);
    if (!patch) continue;
    try {
      applySpecStreamPatch(raw, patch);
    } catch {
      // Only a failed `test` op throws; the rest of the spec still draws.
    }
  }
  return raw;
}

function drawableElement(raw: unknown): UIElement | null {
  if (!raw || typeof raw !== "object") return null;
  const el = raw as Partial<UIElement>;
  if (typeof el.type !== "string" || !KNOWN_TYPES.has(el.type)) return null;
  return {
    ...el,
    type: el.type,
    props: el.props && typeof el.props === "object" ? el.props : {},
    children: Array.isArray(el.children)
      ? el.children.filter((c): c is string => typeof c === "string")
      : [],
  } as UIElement;
}

/** The drawable part of a spec, or null until its root element exists. */
function drawableSpec(input: unknown): Spec | null {
  const raw = input as Partial<Spec>;
  if (typeof raw.root !== "string" || !raw.elements || typeof raw.elements !== "object") {
    return null;
  }
  const elements: Record<string, UIElement> = {};
  for (const [id, el] of Object.entries(raw.elements)) {
    const drawable = drawableElement(el);
    if (drawable) elements[id] = drawable;
  }
  if (!elements[raw.root]) return null;
  const state = raw.state && typeof raw.state === "object" ? raw.state : {};
  return autoFixSpec({ root: raw.root, state, elements }).spec;
}

function titleOf(spec: Spec | null): string {
  const title = spec?.elements[spec.root]?.props.title;
  return typeof title === "string" && title.trim() ? title.trim() : UNTITLED;
}

/** Reads the UI in a fence's `source`; `streaming` while more of it may still arrive. */
export function readSpecSource(source: string, streaming: boolean): SpecReading {
  const { spec: drawn, animate } = splitAnimation(applyLines(source));
  const spec = drawableSpec(drawn);
  const motion = streaming ? null : checkUiAnimation(animate);
  return {
    spec,
    animation: motion?.ok ? motion.animation : null,
    title: titleOf(spec),
  };
}
