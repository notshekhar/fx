/** Keeping a URL and its params tables in step. */
import { row } from "./drafts";
import type { RequestDraft, Row } from "./request";

/** The `:name` segments in the path of a URL, each once. */
export function pathParamNames(url: string): string[] {
    const path = url.split("?", 1)[0]!;
    return [...new Set([...path.matchAll(/(?<=\/):([A-Za-z_][A-Za-z0-9_-]*)/g)].map((match) => match[1]!))];
}

function queryPairs(url: string): [string, string][] {
    const at = url.indexOf("?");
    if (at === -1) return [];
    const query = url.slice(at + 1).split("#", 1)[0]!;
    return query.split("&").filter(Boolean).map((pair) => {
        const equals = pair.indexOf("=");
        return equals === -1 ? [pair, ""] : [pair.slice(0, equals), pair.slice(equals + 1)];
    });
}

/** The table for the URL's `:names`, keeping the values already typed. */
export function pathParamsFor(url: string, rows: readonly Row[]): readonly Row[] {
    const names = pathParamNames(url);
    if (names.length === rows.length && names.every((name, index) => rows[index]!.name === name)) return rows;
    return names.map((name) => rows.find((candidate) => candidate.name === name) ?? row(name));
}

/** The query table for the URL. Rows switched off aren't in a URL, so they stay. */
function queryRowsFor(url: string, rows: readonly Row[]): readonly Row[] {
    const unused = rows.filter(({ enabled }) => enabled);
    const take = (matches: (candidate: Row) => boolean) => {
        const at = unused.findIndex(matches);
        return at === -1 ? undefined : unused.splice(at, 1)[0];
    };
    const listed = queryPairs(url).map(([name, value]) => {
        const kept = take((candidate) => candidate.name === name && candidate.value === value) ?? take((candidate) => candidate.name === name);
        return kept ? { ...kept, value } : row(name, value);
    });
    return [...listed, ...rows.filter(({ enabled }) => !enabled)];
}

/** The query table of a request from elsewhere, whose URL may have params nobody listed: they would be lost with the first edit of the table. */
export function withUnlistedParams(url: string, rows: readonly Row[]): readonly Row[] {
    return [...rows, ...queryPairs(url).filter(([name]) => !rows.some((listed) => listed.name === name)).map(([name, value]) => row(name, value))];
}

/** The draft with a URL just typed. */
export function withUrl(draft: RequestDraft, url: string): RequestDraft {
    return { ...draft, url, params: queryRowsFor(url, draft.params), pathParams: pathParamsFor(url, draft.pathParams) };
}

/** The draft with a query table just edited. */
export function withParams(draft: RequestDraft, params: readonly Row[]): RequestDraft {
    const base = draft.url.split("?", 1)[0]!;
    const query = params.filter(({ enabled, name }) => enabled && name !== "").map(({ name, value }) => (value === "" ? name : `${name}=${value}`));
    return { ...draft, params, url: query.length === 0 ? base : `${base}?${query.join("&")}` };
}
