/** `{{variables}}`: finding them in text, and what an editor is told about each. */

export interface Variable {
    readonly name: string;
    readonly value: string;
    /** Where it comes from: "Request", an environment's name, "Collection". */
    readonly source: string;
    readonly secret: boolean;
}

/** `{{ name }}`, with the name in the first group. */
export const VARIABLE = /\{\{\s*([^{}]+?)\s*\}\}/g;

const MAX_PASSES = 5;

/** Fills in every variable `lookup` knows, also the ones inside values. */
export function interpolate(text: string, lookup: (name: string) => string | undefined): string {
    let filled = text;
    for (let pass = 0; pass < MAX_PASSES && filled.includes("{{"); pass += 1) {
        const next = filled.replace(VARIABLE, (whole, name: string) => lookup(name) ?? whole);
        if (next === filled) break;
        filled = next;
    }
    return filled;
}
