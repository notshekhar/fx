/**
 * Fails when a source file does too many jobs, so new code goes into a file
 * of its own instead of onto the end of the biggest one.
 *
 * A new file stays under MAX_LINES. Files that were already longer are listed
 * in file-size-limits.json at the length they had: they may shrink, never
 * grow. `--update` lowers the list to today's lengths; it raises nothing.
 */
import { join } from "node:path";

const MAX_LINES = 700;
const repo = join(import.meta.dir, "..");
const LIMITS_FILE = join(import.meta.dir, "file-size-limits.json");

export type Lengths = Readonly<Record<string, number>>;

/** What is wrong with each file, given the lengths the long ones are held to. */
export function sizeProblems(lengths: Lengths, limits: Lengths): string[] {
    return Object.entries(lengths).flatMap(([path, lines]) => {
        const limit = Math.max(limits[path] ?? 0, MAX_LINES);
        if (lines <= limit) return [];
        const rule = limits[path] === undefined ? `a file stays under ${MAX_LINES}` : `it was ${limit}, and may only shrink`;
        return [`${path}: ${lines} lines (${rule}). Put the new code in its own file, named for its job.`];
    });
}

/** The list with every file at its length now, without the ones that are short enough or gone. */
export function loweredLimits(lengths: Lengths, limits: Lengths): Lengths {
    return Object.fromEntries(
        Object.entries(limits).flatMap(([path, limit]) => {
            const lines = Math.min(lengths[path] ?? 0, limit);
            return lines > MAX_LINES ? [[path, lines]] : [];
        }),
    );
}

/** Source files git tracks or would: no tests, no generated code. */
async function sourceLengths(): Promise<Lengths> {
    const listed = Bun.spawnSync(["git", "ls-files", "-co", "--exclude-standard", "apps", "packages", "scripts"], { cwd: repo });
    const paths = listed.stdout.toString().split("\n").filter((path) => /\.tsx?$/.test(path) && !/\.(test|gen|d)\.tsx?$/.test(path));
    const lengths = await Promise.all(
        paths.map(async (path) => {
            const file = Bun.file(join(repo, path));
            // A file deleted but not yet staged is still listed.
            return [path, (await file.exists()) ? (await file.text()).split("\n").length - 1 : 0] as const;
        }),
    );
    return Object.fromEntries(lengths);
}

if (import.meta.main) {
    const lengths = await sourceLengths();
    const limits = (await Bun.file(LIMITS_FILE).json()) as Lengths;
    if (process.argv.includes("--update")) {
        await Bun.write(LIMITS_FILE, `${JSON.stringify(loweredLimits(lengths, limits), null, 4)}\n`);
    }
    const problems = sizeProblems(lengths, limits);
    for (const problem of problems) console.error(`✗ ${problem}`);
    if (problems.length > 0) process.exit(1);
    console.log(`✓ no source file grew past its limit (${Object.keys(lengths).length} files)`);
}
