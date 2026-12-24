/** What a request still needs before it can be sent as meant: values for its `:path` params and its `{{variables}}`. */
import { filledRows } from "./drafts";
import type { RequestDraft, Row } from "./request";
import { interpolate, type Variable, VARIABLE } from "./variables";

/** By name; null where it isn't known what there is, so nothing is called missing. */
export type KnownVariables = ReadonlyMap<string, Variable> | null;

/** The process's own variables aren't listed, so nothing can be said about them. */
const isFromProcess = (name: string) => name.startsWith("process.env.");

const variableNames = (text: string) => [...text.matchAll(VARIABLE)].map((match) => match[1]!);

/** Why `{{name}}` won't become a value, or null when it will. */
export function variableProblem(name: string, known: KnownVariables): string | null {
    if (known === null || isFromProcess(name)) return null;
    const variable = known.get(name);
    if (!variable) return `${name} isn't defined`;
    if (variable.value === "") return `${name} is empty`;
    const inner = variableNames(interpolate(variable.value, (other) => known.get(other)?.value)).find((other) => !isFromProcess(other));
    return inner === undefined ? null : `${name} needs ${inner}, which isn't defined`;
}

function textProblem(text: string, known: KnownVariables): string | null {
    return variableNames(text).map((name) => variableProblem(name, known)).find((problem) => problem !== null) ?? null;
}

/** Each `:name` of the URL that has no value, and why. */
export function paramProblems(rows: readonly Row[], known: KnownVariables): ReadonlyMap<string, string> {
    return new Map(
        rows.flatMap(({ name, value }): [string, string][] => {
            const problem = value.trim() === "" ? `${name} has no value` : textProblem(value, known);
            return problem === null ? [] : [[name, problem]];
        }),
    );
}

export type MissingPlace = "url" | "params" | "headers" | "auth" | "body" | "message";

export interface Missing {
    readonly kind: "param" | "variable";
    readonly name: string;
    readonly problem: string;
    /** Every part of the request that needs it. */
    readonly places: readonly MissingPlace[];
}

const rowTexts = (rows: readonly Row[]) => filledRows(rows).filter(({ enabled }) => enabled).flatMap(({ name, value }) => [name, value]);

function bodyTexts({ mode, json, text, xml, form, multipart, filePath, fileContentType, query, queryVariables }: RequestDraft["body"]): readonly string[] {
    const texts: Readonly<Record<string, readonly string[]>> = {
        json: [json],
        text: [text],
        xml: [xml],
        "form-urlencoded": rowTexts(form),
        "multipart-form": rowTexts(multipart),
        file: [filePath, fileContentType],
        graphql: [query, queryVariables],
    };
    return texts[mode] ?? [];
}

function authTexts({ mode, token, username, password }: RequestDraft["auth"]): readonly string[] {
    if (mode === "bearer") return [token];
    return mode === "basic" ? [username, password] : [];
}

/** The text of each part of a request that is sent. */
function sentTexts(draft: RequestDraft): readonly (readonly [MissingPlace, readonly string[]])[] {
    const { url, pathParams, headers, auth, body, type, messages } = draft;
    const shared = [["url", [url]], ["params", pathParams.map(({ value }) => value)]] as const;
    if (type === "udp") return [...shared, ["message", messages.map(({ data }) => data)]];
    const called = [...shared, ["headers", rowTexts(headers)], ["auth", authTexts(auth)]] as const;
    return type === "websocket" ? [...called, ["message", messages.map(({ data }) => data)]] : [...called, ["body", bodyTexts(body)]];
}

/** Everything a request needs and doesn't have, each once. */
export function missingIn(draft: RequestDraft, known: KnownVariables): readonly Missing[] {
    const params = draft.pathParams
        .filter(({ value }) => value.trim() === "")
        .map(({ name }): Missing => ({ kind: "param", name, problem: `${name} has no value`, places: ["params"] }));
    const variables = new Map<string, Missing>();
    for (const [place, texts] of sentTexts(draft)) {
        for (const name of texts.flatMap(variableNames)) {
            const problem = variableProblem(name, known);
            const places = variables.get(name)?.places ?? [];
            if (problem !== null && !places.includes(place)) variables.set(name, { kind: "variable", name, problem, places: [...places, place] });
        }
    }
    return [...params, ...variables.values()];
}
