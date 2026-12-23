/**
 * Files dropped here into a thread that runs on another machine: its agent
 * can't read this disk, so they are copied to that one, folders whole.
 */
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, open, readdir, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, posix } from "node:path";

import { safeParts } from "../core/messageImages.js";
import type { FileChunk } from "./protocol.js";

/** Held in memory at both ends, and base64 makes it a third larger on the way. */
const CHUNK_BYTES = 4 * 1024 * 1024;
/** Past these a drop is more likely a slip, such as a whole home folder, than something to wait for. */
const MAX_BYTES = 1024 * 1024 * 1024;
const MAX_FILES = 5_000;
/** Small files sent at once: one at a time, each would wait out the whole trip there and back. */
const FILES_AT_ONCE = 16;
/** What was dropped is a copy, so it is not kept for good. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

interface Outgoing {
  readonly path: string;
  /** Where it goes inside the transfer, `/` between its parts. */
  readonly name: string;
  readonly bytes: number;
}

type SendChunk = (chunk: FileChunk) => Promise<unknown>;

/** Copies files and folders through `send`; resolves with each one's path on the other machine. */
export async function sendFiles(paths: readonly string[], machineName: string, send: SendChunk): Promise<string[]> {
  const names = uniqueNames(paths);
  const files = await outgoing(paths, names);
  if (files.length === 0) throw new Error("There are no files in there to copy.");
  const transfer = randomUUID();
  const written = new Map<string, string>();
  const waiting = [...files];
  const sendNext = async (): Promise<void> => {
    for (let file = waiting.shift(); file; file = waiting.shift()) written.set(file.name, await sendFile(file, transfer, send));
  };
  try {
    await Promise.all(Array.from({ length: Math.min(FILES_AT_ONCE, files.length) }, sendNext));
  } catch (error) {
    waiting.length = 0;
    if (/method not found/i.test(String(error))) throw new Error(`Update oren on ${machineName} to drop files into its threads.`);
    throw error;
  }
  const root = rootOf(files[0]!.name, written.get(files[0]!.name)!);
  return names.map((name) => `${root}/${name}`);
}

/** The transfer's folder there, told from where one of its files landed. */
function rootOf(name: string, path: string): string {
  return path.slice(0, -(name.length + 1));
}

/** Two dropped files may share a name, coming from two folders. */
function uniqueNames(paths: readonly string[]): string[] {
  const taken = new Set<string>();
  return paths.map((path) => {
    const own = basename(path);
    let name = own;
    for (let copy = 2; taken.has(name); copy++) name = `${copy}-${own}`;
    taken.add(name);
    return name;
  });
}

async function outgoing(paths: readonly string[], names: readonly string[]): Promise<Outgoing[]> {
  const files: Outgoing[] = [];
  let bytes = 0;
  const add = async (path: string, name: string): Promise<void> => {
    const info = await stat(path);
    if (info.isDirectory()) {
      for (const entry of await readdir(path, { withFileTypes: true })) {
        // A link inside a folder may lead out of it, or round in a circle.
        if (entry.isFile() || entry.isDirectory()) await add(join(path, entry.name), posix.join(name, entry.name));
      }
      return;
    }
    if (!info.isFile()) return;
    files.push({ path, name, bytes: info.size });
    bytes += info.size;
    if (files.length > MAX_FILES || bytes > MAX_BYTES) {
      throw new Error(`That is too much to copy to another machine: at most ${MAX_BYTES / 1024 ** 3} GB and ${MAX_FILES.toLocaleString("en")} files at a time.`);
    }
  };
  for (const [index, path] of paths.entries()) await add(path, names[index]!);
  return files;
}

/** Resolves with the file's path there. */
async function sendFile({ path, name }: Outgoing, transfer: string, send: SendChunk): Promise<string> {
  const file = await open(path);
  try {
    const buffer = Buffer.alloc(CHUNK_BYTES);
    let there = "";
    for (let first = true; ; first = false) {
      const { bytesRead } = await file.read(buffer, 0, CHUNK_BYTES);
      // An empty file still has to be made.
      if (bytesRead === 0 && !first) return there;
      const answer = await send({ transfer, name, first, data: buffer.toString("base64", 0, bytesRead) });
      there = (answer as { path: string }).path;
    }
  } finally {
    await file.close();
  }
}

/** The other end: writes what `sendFiles` sends, under one folder. */
export class ReceivedFiles {
  readonly #root: string;

  constructor(root: string) {
    this.#root = root;
  }

  async write({ transfer, name, first, data }: FileChunk): Promise<{ path: string }> {
    const path = join(this.#root, ...safeParts(`${transfer}/${name}`));
    const bytes = Buffer.from(data, "base64");
    if (first) {
      await this.#dropOld();
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, bytes);
    } else {
      await appendFile(path, bytes);
    }
    return { path };
  }

  async #dropOld(): Promise<void> {
    const transfers = await readdir(this.#root).catch(() => []);
    await Promise.all(
      transfers.map(async (transfer) => {
        const folder = join(this.#root, transfer);
        const info = await stat(folder).catch(() => null);
        if (info && Date.now() - info.mtimeMs > KEEP_MS) await rm(folder, { recursive: true, force: true });
      }),
    );
  }
}
