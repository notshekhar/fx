/**
 * Moves oren's version — apps/desktop/package.json, which the packaged app and
 * the release tag both read — and prints the tag to push.
 *
 *   bun run bump patch          # 0.1.0 → 0.1.1
 *   bun run bump minor          # 0.1.0 → 0.2.0
 *   bun run bump major          # 0.1.0 → 1.0.0
 *   bun run bump 0.4.2          # an explicit version
 *
 * Only the `version` line is rewritten, so formatting and key order stay.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MANIFEST = join(import.meta.dir, "..", "apps", "desktop", "package.json");
const VERSION_LINE = /("version":\s*")([^"]+)(")/;
const LEVELS = ["patch", "minor", "major"] as const;
type Level = (typeof LEVELS)[number];

function bump(version: string, level: Level): string {
  const parts = version.split(".").map(Number);
  const [major = NaN, minor = NaN, patch = NaN] = parts;
  if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n) || n < 0)) {
    throw new Error(`current version is not semver: ${version}`);
  }
  if (level === "major") return `${major + 1}.0.0`;
  if (level === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

function nextVersion(current: string, arg: string): string {
  if (/^\d+\.\d+\.\d+$/.test(arg)) return arg;
  if ((LEVELS as readonly string[]).includes(arg)) return bump(current, arg as Level);
  throw new Error(`usage: bun run bump <${LEVELS.join("|")}|x.y.z>`);
}

const text = readFileSync(MANIFEST, "utf8");
const current = text.match(VERSION_LINE)?.[2];
if (!current) throw new Error(`no version in ${MANIFEST}`);
const next = nextVersion(current, process.argv[2] ?? "");
writeFileSync(MANIFEST, text.replace(VERSION_LINE, `$1${next}$3`));
console.log(`oren ${current} → ${next}`);
console.log(`next: commit, then  git tag v${next} && git push origin main v${next}`);
