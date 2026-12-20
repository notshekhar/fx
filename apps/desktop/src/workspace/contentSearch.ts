/**
 * Project content search, for the ⌘⇧F dialog (`projects.searchContents`).
 *
 * ripgrep when it is on PATH — it honours .gitignore, skips binaries and is
 * the tool every editor uses — and a plain walk over the workspace listing
 * when it is not, so search still works on a machine without `rg`. Both give
 * t3code's answer: one row per matching line, ranges as UTF-16 offsets into
 * that line, and an invalid regex searched as a literal with the reason.
 */
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

import { listWorkspaceEntries } from "./workspaceFiles";

export interface ContentSearchInput {
    readonly cwd: string;
    readonly query: string;
    readonly limit: number;
    readonly caseSensitive: boolean;
    readonly wholeWord: boolean;
    readonly useRegex: boolean;
}

export interface ContentMatch {
    readonly path: string;
    readonly lineNumber: number;
    readonly lineContent: string;
    readonly matchRanges: readonly { readonly start: number; readonly end: number }[];
}

export interface ContentSearchResult {
    readonly matches: ContentMatch[];
    readonly truncated: boolean;
    readonly regexFallbackError?: string;
}

/** t3code's caps: a minified bundle cannot flood the dialog with one line or one file. */
const MAX_LINE_LENGTH = 512;
const MAX_MATCHES_PER_FILE = 100;
/** Bigger files are generated or data; neither belongs in a code search. */
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const FALLBACK_MAX_FILE_BYTES = 1024 * 1024;

export async function searchContents(
    input: ContentSearchInput,
    runRipgrep: RipgrepRunner = spawnRipgrep,
): Promise<ContentSearchResult> {
    const root = resolve(input.cwd);
    const first = await runRipgrep(root, ripgrepArgs(input, input.useRegex), input.limit + 1);
    if (first === null) return searchByWalking(root, input);
    if (input.useRegex && first.exitCode === 2 && first.matches.length === 0) {
        const literal = await runRipgrep(root, ripgrepArgs(input, false), input.limit + 1);
        if (literal === null) return searchByWalking(root, input);
        return finish(literal.matches, input.limit, firstLine(first.stderr) || "Invalid regex");
    }
    return finish(first.matches, input.limit);
}

function finish(matches: ContentMatch[], limit: number, regexFallbackError?: string): ContentSearchResult {
    return {
        matches: matches.slice(0, limit),
        truncated: matches.length > limit,
        ...(regexFallbackError === undefined ? {} : { regexFallbackError }),
    };
}

const firstLine = (text: string) => text.trim().split("\n")[0] ?? "";

// ─── ripgrep ─────────────────────────────────────────────────────────────────

export interface RipgrepRun {
    readonly matches: ContentMatch[];
    readonly exitCode: number | null;
    readonly stderr: string;
}

/** Runs rg; null when it is not installed. Seam for tests. */
export type RipgrepRunner = (root: string, args: readonly string[], stopAfter: number) => Promise<RipgrepRun | null>;

export function ripgrepArgs(input: ContentSearchInput, regex: boolean): string[] {
    return [
        "--json",
        "--max-count",
        String(MAX_MATCHES_PER_FILE),
        "--max-filesize",
        String(MAX_FILE_BYTES),
        input.caseSensitive ? "--case-sensitive" : "--ignore-case",
        ...(input.wholeWord ? ["--word-regexp"] : []),
        ...(regex ? [] : ["--fixed-strings"]),
        "--",
        input.query,
        ".",
    ];
}

function spawnRipgrep(root: string, args: readonly string[], stopAfter: number): Promise<RipgrepRun | null> {
    return new Promise((done) => {
        const child = spawn("rg", [...args], { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
        const matches: ContentMatch[] = [];
        let stderr = "";
        let pending = "";
        child.on("error", () => done(null));
        child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf8")));
        child.stdout.on("data", (chunk: Buffer) => {
            pending += chunk.toString("utf8");
            const lines = pending.split("\n");
            pending = lines.pop() ?? "";
            for (const line of lines) {
                const match = parseRipgrepLine(line);
                if (match) matches.push(match);
            }
            // Enough to fill the page and say it is truncated; the rest is waste.
            if (matches.length >= stopAfter) child.kill();
        });
        child.on("close", (exitCode) => done({ matches, exitCode, stderr }));
    });
}

/** One `--json` record, as a match row; anything that is not a match is null. */
export function parseRipgrepLine(line: string): ContentMatch | null {
    if (!line.startsWith('{"type":"match"')) return null;
    const data = (JSON.parse(line) as { data: RipgrepMatchData }).data;
    const text = data.lines.text;
    if (text === undefined || data.path.text === undefined) return null;
    const raw = text.replace(/\r?\n$/, "");
    const lineContent = raw.slice(0, MAX_LINE_LENGTH);
    const bytes = Buffer.from(raw, "utf8");
    const ranges = data.submatches
        .map((submatch) => ({
            start: utf16Offset(bytes, submatch.start),
            end: utf16Offset(bytes, submatch.end),
        }))
        .filter((range) => range.end <= lineContent.length);
    return {
        path: data.path.text.replace(/^\.\//, ""),
        lineNumber: data.line_number,
        lineContent,
        matchRanges: ranges,
    };
}

interface RipgrepMatchData {
    readonly path: { readonly text?: string };
    readonly lines: { readonly text?: string };
    readonly line_number: number;
    readonly submatches: readonly { readonly start: number; readonly end: number }[];
}

/** rg reports byte offsets; the dialog highlights by JS string index. */
function utf16Offset(bytes: Buffer, byteOffset: number): number {
    return bytes.subarray(0, byteOffset).toString("utf8").length;
}

// ─── the fallback walk ───────────────────────────────────────────────────────

async function searchByWalking(root: string, input: ContentSearchInput): Promise<ContentSearchResult> {
    const { pattern, regexFallbackError } = buildPattern(input);
    const { entries } = await listWorkspaceEntries(root);
    const matches: ContentMatch[] = [];
    for (const entry of entries) {
        if (entry.kind !== "file") continue;
        const text = await readSearchableText(join(root, entry.path));
        if (text === null) continue;
        collectFileMatches(entry.path, text, pattern, matches, input.limit + 1);
        if (matches.length > input.limit) break;
    }
    return finish(matches, input.limit, regexFallbackError);
}

export function buildPattern(input: ContentSearchInput): { pattern: RegExp; regexFallbackError?: string } {
    const flags = input.caseSensitive ? "gu" : "giu";
    const escaped = input.query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const wrap = (source: string) => (input.wholeWord ? `\\b(?:${source})\\b` : source);
    if (!input.useRegex) return { pattern: new RegExp(wrap(escaped), flags) };
    try {
        return { pattern: new RegExp(wrap(input.query), flags) };
    } catch (error) {
        return {
            pattern: new RegExp(wrap(escaped), flags),
            regexFallbackError: error instanceof Error ? error.message : "Invalid regex",
        };
    }
}

/** A file's text, or null for one too big or binary (a NUL byte, as git decides). */
async function readSearchableText(path: string): Promise<string | null> {
    try {
        const buffer = await readFile(path);
        if (buffer.length > FALLBACK_MAX_FILE_BYTES || buffer.includes(0)) return null;
        return buffer.toString("utf8");
    } catch {
        return null;
    }
}

function collectFileMatches(path: string, text: string, pattern: RegExp, into: ContentMatch[], cap: number): void {
    let inFile = 0;
    const lines = text.split(/\r?\n/);
    for (let index = 0; index < lines.length && inFile < MAX_MATCHES_PER_FILE && into.length < cap; index++) {
        const line = lines[index]!;
        const lineContent = line.slice(0, MAX_LINE_LENGTH);
        const ranges = [...line.matchAll(pattern)]
            .filter((match) => match[0].length > 0)
            .map((match) => ({ start: match.index, end: match.index + match[0].length }));
        if (ranges.length === 0) continue;
        into.push({
            path,
            lineNumber: index + 1,
            lineContent,
            matchRanges: ranges.filter((range) => range.end <= lineContent.length),
        });
        inFile += 1;
    }
}
