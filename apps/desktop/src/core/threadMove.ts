/**
 * Moving a thread to another machine: this end packs it and hands out the
 * files it mentions; the other keeps those files, then unpacks it.
 *
 * What travels is the conversation, its subthreads and artifacts, and the
 * pictures and dropped files it points at. The project's own files don't: the
 * thread carries on in that machine's checkout. Every path in the text is
 * rewritten to where it is there, so links and pictures still open and the
 * agent reads the right files. Agents keep their sessions on their own disk, so
 * the next turn there opens a new one, which is told the thread (handoff.ts).
 */
import { randomUUID } from "node:crypto";
import { open, readdir, stat } from "node:fs/promises";
import { basename, dirname, join, sep } from "node:path";

import type { TranscriptMessage } from "@oren/transcript";

import { readThread, writeThread, type Row, type ThreadCopy } from "../store/threadCopy.js";
import type { Store } from "../store/index.js";
import { messageText } from "./conversation.js";
import type { MessageImages } from "./messageImages.js";

/** A file read or written at once; base64 makes it a third larger on the way. */
const CHUNK_BYTES = 4 * 1024 * 1024;
/** A bigger file stays rather than holding the move up. */
const FILE_MAX_BYTES = 200 * 1024 * 1024;

/** A thread and what hangs under it, parents before their children. */
export interface PackedThread {
  readonly threads: readonly (ThreadCopy & { readonly artifacts: readonly Row[] })[];
  readonly files: readonly PackedFile[];
  /** What it mentions that can't come along: files too big, and folders that were never dropped into oren. */
  readonly leftBehind: readonly string[];
}

/** A file on this machine the conversation shows or points its agent at. */
export interface PackedFile {
  readonly path: string;
  /** What to call it there, `/` between the parts of one in a folder. */
  readonly name: string;
  /** The dropped folder it is in, which is what the conversation mentions. */
  readonly folder?: string;
}

export interface MovedFile {
  readonly from: string;
  readonly to: string;
}

export interface UnpackRequest {
  readonly packed: PackedThread;
  /** The thread's new id: it is a new thread here, so nothing about the old one can touch it. */
  readonly sessionId: string;
  readonly cwd: string;
  readonly files: readonly MovedFile[];
}

export interface FilePiece {
  /** Base64. */
  readonly data: string;
  readonly last: boolean;
}

/** The thread and every one under it, parents first. */
export function threadFamily(store: Store, sessionId: string): string[] {
  return [sessionId, ...store.sessions.children(sessionId).flatMap(({ id }) => threadFamily(store, id))];
}

export async function packThread(store: Store, images: MessageImages, sessionId: string): Promise<PackedThread> {
  const threads = threadFamily(store, sessionId).map((id) => {
    const copy = readThread(store.db, id);
    if (!copy) throw new Error(`Unknown sessionId: ${id}`);
    return { ...copy, artifacts: store.db.prepare("SELECT * FROM artifacts WHERE session_id = ?").all(id) as Row[] };
  });
  // Files dropped here from yet another machine (machines/fileTransfer.ts): never a project's own, even when that is the home folder.
  const received = join(dirname(images.root), "received") + sep;
  const mentioned = new Set<string>();
  for (const { session, messages } of threads) {
    for (const path of images.list(String(session["id"]))) mentioned.add(path);
    const project = [session["cwd"], session["worktree_path"]].flatMap((folder) => (folder ? [String(folder) + sep] : []));
    for (const path of messages.flatMap(filesIn)) {
      if (path.startsWith(received) || !project.some((folder) => path.startsWith(folder))) mentioned.add(path);
    }
  }
  const files: PackedFile[] = [];
  const leftBehind: string[] = [];
  for (const [index, path] of [...mentioned].entries()) {
    const found = await filesAt(path, `${index}-${basename(path)}`, path.startsWith(received));
    if (found === "too much") leftBehind.push(path);
    else files.push(...found);
  }
  return { threads, files, leftBehind };
}

/** The files a mentioned path stands for; none when nothing is there any more. A folder's only if it was `dropped`. */
async function filesAt(path: string, name: string, dropped: boolean): Promise<PackedFile[] | "too much"> {
  const info = await stat(path).catch(() => null);
  if (info?.isFile()) return info.size <= FILE_MAX_BYTES ? [{ path, name }] : "too much";
  if (!info?.isDirectory()) return [];
  if (!dropped) return "too much";
  const entries = await readdir(path, { recursive: true, withFileTypes: true });
  return entries.flatMap((entry) => {
    if (!entry.isFile()) return [];
    const inside = join(entry.parentPath, entry.name);
    return [{ path: inside, name: name + inside.slice(path.length), folder: path }];
  });
}

/** Absolute paths as the composer writes them: bare, or quoted when they hold a space. */
const PATHS = /"(\/[^"\n]+)"|(?<!\S)(\/\S+)/g;
/** A hidden file or folder holds settings and keys: naming one is no wish to copy it. */
const HIDDEN = /\/\.(?!oren\/)/;
const IMAGE_LINE = /^\/.*\.(png|jpe?g|webp|gif|svg)$/i;

/** The files the person gave the agent by path, and the pictures its tools made. */
function filesIn(row: Row): string[] {
  const message = JSON.parse(String(row["body"])) as TranscriptMessage;
  if (message.role === "user") return pathsIn(messageText(message));
  return message.parts.flatMap((part) =>
    "output" in part && typeof part.output === "string" ? part.output.split("\n").map((line) => line.trim()).filter((line) => IMAGE_LINE.test(line)) : [],
  );
}

/** The absolute paths in what the person wrote. */
function pathsIn(text: string): string[] {
  return [...text.matchAll(PATHS)].flatMap(([, quoted, bare]) => {
    // A path that ends a sentence brings its punctuation along.
    const path = quoted ?? bare!.replace(/[.,;:!?)]+$/, "");
    return HIDDEN.test(path) ? [] : [path];
  });
}

/** The files of this machine a message not sent yet names. Not folders: "look in /usr" is no wish to copy it. */
export async function filesNamedIn(text: string): Promise<string[]> {
  const paths = [...new Set(pathsIn(text))];
  const found = await Promise.all(paths.map((path) => stat(path).then((info) => info.isFile(), () => false)));
  return paths.filter((_path, index) => found[index]);
}

export async function readPiece(path: string, offset: number): Promise<FilePiece> {
  const file = await open(path);
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(CHUNK_BYTES), 0, CHUNK_BYTES, offset);
    return { data: buffer.toString("base64", 0, bytesRead), last: bytesRead < CHUNK_BYTES };
  } finally {
    await file.close();
  }
}

/** Saves the thread and those under it as threads of this machine; resolves with their ids, its own first. */
export function unpackThread(store: Store, { packed, sessionId, cwd, files }: UnpackRequest): string[] {
  const ids = new Map(packed.threads.map(({ session }, index) => [String(session["id"]), index === 0 ? sessionId : randomUUID()]));
  const made: string[] = [];
  try {
    for (const thread of packed.threads) {
      const id = ids.get(String(thread.session["id"]))!;
      const moved = pathMover(thread.session, cwd, files);
      const session = movedSession(thread.session, id, ids, cwd, moved);
      const messages = thread.messages.map((row) => ({ ...row, session_id: id, body: JSON.stringify(mapStrings(JSON.parse(String(row["body"])), moved)) }));
      writeThread(store.db, { ...thread, session, messages }, thread.artifacts.map((row) => ({ ...row, session_id: id, cwd })));
      made.push(id);
    }
  } catch (error) {
    for (const id of made.toReversed()) store.sessions.delete(id);
    throw error;
  }
  return made;
}

function movedSession(row: Row, id: string, ids: ReadonlyMap<string, string>, cwd: string, moved: (text: string) => string): Row {
  const parent = ids.get(String(row["parent_id"])) ?? null;
  const first = row["first_user_message"];
  return {
    ...row,
    id,
    cwd,
    // A subthread moved by itself leaves its parent behind.
    parent_id: parent,
    kind: parent ? row["kind"]! : null,
    branched_from: parent ? (row["branched_from"] ?? null) : null,
    first_user_message: typeof first === "string" ? moved(first) : null,
    // The agent's session, the worktree and the checkpoints stay on the machine they are on.
    acp_session: null,
    acp_agent: null,
    context: null,
    worktree_path: null,
    branch: null,
  };
}

/** Rewrites the paths in a text: files brought along, and the project folder. */
function pathMover(session: Row, cwd: string, files: readonly MovedFile[]): (text: string) => string {
  const folders = [session["worktree_path"], session["cwd"]].flatMap((from) => (from && from !== "/" ? [{ from: String(from), to: cwd }] : []));
  const targets = new Map([...files, ...folders].map(({ from, to }) => [from, to]));
  if (targets.size === 0) return (text) => text;
  // The longest first: a worktree or a file may lie inside another of them.
  const names = [...targets.keys()].sort((a, b) => b.length - a.length).map((path) => path.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"));
  // Whole names only: `/work/app` is not in `/work/app-2`, nor in `/private/work/app`.
  const found = new RegExp(`(?<![\\w.-])(?:${names.join("|")})(?![\\w-]|\\.\\w)`, "g");
  return (text) => text.replace(found, (path) => targets.get(path)!);
}

function mapStrings(value: unknown, change: (text: string) => string): unknown {
  if (typeof value === "string") return change(value);
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, change));
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapStrings(item, change)]));
}
