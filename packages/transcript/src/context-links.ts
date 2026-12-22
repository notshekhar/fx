/**
 * A reference in a prompt to a thread, a project, a model or a pull request
 * (t3code's `@` and `#` mentions), as it is written in the message: a
 * markdown link to `oren-context://<kind>/<value>`. The composer draws it as a
 * chip, the transcript keeps it as written, and oren core tells the agent what
 * each one means when the message is sent. Shared by both, so the format has
 * one definition. Runtime-import-free like the rest of transcript/.
 */

export type ContextKind = "thread" | "project" | "model" | "pr";

const KINDS: ReadonlySet<string> = new Set<ContextKind>(["thread", "project", "model", "pr"]);

export const CONTEXT_SCHEME = "oren-context:";
const PREFIX = `${CONTEXT_SCHEME}//`;

export interface ContextRef {
    readonly kind: ContextKind;
    /** A thread id, a folder path, an `<agent>/<model>` id or a PR number. */
    readonly value: string;
    /** What else the agent is told (a PR's url and branch). */
    readonly params: Readonly<Record<string, string>>;
}

export interface ContextLink extends ContextRef {
    readonly label: string;
    readonly source: string;
    readonly start: number;
    readonly end: number;
}

const LINK = /\[((?:\\.|[^\]\\\n])*)\]\((oren-context:\/\/[^)\s]+)\)/g;

export function contextHref(kind: ContextKind, value: string, params: Readonly<Record<string, string>> = {}): string {
    const query = new URLSearchParams(params).toString();
    return `${PREFIX}${kind}/${encodeURIComponent(value)}${query ? `?${query}` : ""}`;
}

/** The link the composer writes for a reference. */
export function contextLinkText(ref: ContextRef, label: string): string {
    const clean = label.replace(/[[\]\\\r\n]+/g, " ").replace(/\s+/g, " ").trim() || ref.kind;
    return `[${clean}](${contextHref(ref.kind, ref.value, ref.params)})`;
}

export function parseContextHref(href: string): ContextRef | null {
    if (!href.startsWith(PREFIX)) return null;
    const rest = href.slice(PREFIX.length);
    const slash = rest.indexOf("/");
    if (slash < 0) return null;
    const kind = rest.slice(0, slash);
    if (!KINDS.has(kind)) return null;
    const [encoded = "", query = ""] = rest.slice(slash + 1).split("?", 2);
    let value: string;
    try {
        value = decodeURIComponent(encoded);
    } catch {
        return null;
    }
    if (!value) return null;
    return { kind: kind as ContextKind, value, params: Object.fromEntries(new URLSearchParams(query)) };
}

/** Every reference written in `text`, in order. */
export function findContextLinks(text: string): ContextLink[] {
    const links: ContextLink[] = [];
    for (const match of text.matchAll(LINK)) {
        const ref = parseContextHref(match[2] ?? "");
        if (!ref) continue;
        const start = match.index ?? 0;
        links.push({ ...ref, label: (match[1] ?? "").replace(/\\(.)/g, "$1"), source: match[0], start, end: start + match[0].length });
    }
    return links;
}
