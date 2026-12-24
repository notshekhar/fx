/** What a request takes from its environment, folders and collection. */
import { interpolate, type Auth, type EnvironmentDraft, type RequestDraft, type Row, type ScopeDraft, type Scripts, type Variable } from "@oren/api-client";

/** Everything around a request that has a say in how it is sent. */
export interface RequestScope {
  readonly root: string;
  readonly collection: ScopeDraft;
  /** The folders it is in, the nearest first. */
  readonly folders: readonly ScopeDraft[];
  /** With secrets filled in, and what scripts set; null when none is chosen. */
  readonly environment: EnvironmentDraft | null;
  /** What scripts set for this session. */
  readonly runtime: Readonly<Record<string, string>>;
  /** The collection's `.env`. */
  readonly dotenv: Readonly<Record<string, string>>;
}

const PROCESS_ENV = "process.env.";

export function valuesOf(rows: readonly Row[]): Record<string, string> {
  return Object.fromEntries(rows.filter(({ enabled, name }) => enabled && name !== "").map(({ name, value }) => [name, value]));
}

/** Each place a variable can come from, the one that wins first. */
function layersOf(scope: RequestScope, own: readonly Row[], ownSource: string): { readonly source: string; readonly values: Record<string, string>; readonly secrets?: ReadonlySet<string> }[] {
  const { environment } = scope;
  return [
    { source: "Runtime", values: { ...scope.runtime } },
    { source: ownSource, values: valuesOf(own) },
    ...scope.folders.map(({ name, variables }) => ({ source: name, values: valuesOf(variables) })),
    ...(environment
      ? [{ source: environment.name, values: valuesOf(environment.variables), secrets: new Set(environment.variables.filter(({ secret }) => secret).map(({ name }) => name)) }]
      : []),
    { source: "Collection", values: valuesOf(scope.collection.variables) },
  ];
}

/** Every variable a request can use, once each. The process's own environment is left out: it is long and private. */
export function variablesFor(scope: RequestScope, own: readonly Row[], ownSource = "Request"): Variable[] {
  const found = new Map<string, Variable>();
  for (const { source, values, secrets } of layersOf(scope, own, ownSource)) {
    for (const [name, value] of Object.entries(values)) {
      if (!found.has(name)) found.set(name, { name, value, source, secret: secrets?.has(name) ?? false });
    }
  }
  return [...found.values()];
}

export type Fill = (text: string) => string;

export function lookupIn(scope: RequestScope, own: readonly Row[]): (name: string) => string | undefined {
  const layers = layersOf(scope, own, "Request");
  return (name) => {
    if (name.startsWith(PROCESS_ENV)) {
      const key = name.slice(PROCESS_ENV.length);
      return scope.dotenv[key] ?? process.env[key];
    }
    return layers.find(({ values }) => Object.hasOwn(values, name))?.values[name];
  };
}

export function fillerFor(scope: RequestScope, own: readonly Row[]): Fill {
  const lookup = lookupIn(scope, own);
  return (text) => interpolate(text, lookup);
}

/** The rows of every scope as one, outermost first, a later one replacing an earlier by its name in any case. */
export function mergedHeaders(scope: RequestScope, draft: RequestDraft, fill: Fill): [string, string][] {
  const merged = new Map<string, [string, string]>();
  const rows = [scope.collection, ...scope.folders.toReversed(), draft].flatMap(({ headers }) => headers);
  for (const { name, value, enabled } of rows) {
    const filled = fill(name);
    if (!enabled || filled === "") continue;
    merged.delete(filled.toLowerCase());
    merged.set(filled.toLowerCase(), [filled, fill(value)]);
  }
  return [...merged.values()];
}

/** The auth in force: `inherit` asks the folder around it, up to the collection. */
export function authFor(scope: RequestScope, own: Auth): Auth {
  return [own, ...scope.folders.map(({ auth }) => auth), scope.collection.auth].find(({ mode }) => mode !== "inherit") ?? scope.collection.auth;
}

export interface LabelledScript {
  readonly label: string;
  readonly code: string;
}

const PHASE_LABEL: Readonly<Record<keyof Scripts, string>> = { pre: "before", post: "after", tests: "tests" };

/** The scripts of one phase that say something: outside in before a send, inside out after it. */
export function scriptsFor(scope: RequestScope, draft: RequestDraft, phase: keyof Scripts): LabelledScript[] {
  const outsideIn = [
    { label: "collection", code: scope.collection.scripts[phase] },
    ...scope.folders.toReversed().map(({ name, scripts }) => ({ label: `folder ${name}`, code: scripts[phase] })),
    { label: "request", code: draft.scripts[phase] },
  ]
    .filter(({ code }) => code.trim() !== "")
    .map(({ label, code }) => ({ label: `${label} · ${PHASE_LABEL[phase]}`, code }));
  return phase === "pre" ? outsideIn : outsideIn.toReversed();
}
