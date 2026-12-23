/**
 * Moves a thread from one machine to another, either of which may be this one.
 * The two may not know each other, so everything passes through here. The
 * thread leaves its old machine only once it is whole on the new one.
 */
import { randomUUID } from "node:crypto";

import type { FilePiece, MovedFile, PackedThread } from "../core/threadMove.js";

/** One end: this machine's core, or another machine. */
export interface ThreadHome {
  readonly name: string;
  call(method: string, params: unknown): Promise<unknown>;
}

export interface MovedThread {
  readonly sessionId: string;
  /** Files and folders the conversation mentions that couldn't come along. */
  readonly leftBehind: readonly string[];
  /** The old one couldn't be deleted, so the thread is on both machines. */
  readonly stillThere: boolean;
}

export async function moveThread(from: ThreadHome, to: ThreadHome, thread: { sessionId: string; cwd: string }): Promise<MovedThread> {
  const packed = (await ask(from, "thread.pack", { sessionId: thread.sessionId })) as PackedThread;
  const sessionId = randomUUID();
  try {
    const files: MovedFile[] = [];
    for (const { path, name, folder } of packed.files) {
      const there = await copyFile(from, to, { path, sessionId, name });
      files.push({ from: path, to: there });
      if (folder) files.push({ from: folder, to: there.slice(0, folder.length - path.length) });
    }
    await ask(to, "thread.unpack", { packed, sessionId, cwd: thread.cwd, files });
  } catch (error) {
    await to.call("thread.dropFiles", { sessionId }).catch(() => undefined);
    throw error;
  }
  const stillThere = await removeThreads(from, packed).then(() => false, () => true);
  return { sessionId, leftBehind: packed.leftBehind, stillThere };
}

/** Children first: a thread whose parent is gone would show as one of its own. */
async function removeThreads(home: ThreadHome, { threads }: PackedThread): Promise<void> {
  for (const { session } of threads.toReversed()) await home.call("session.delete", { sessionId: session["id"] });
}

/** Resolves with the file's path there. */
async function copyFile(from: ThreadHome, to: ThreadHome, file: { path: string; sessionId: string; name: string }): Promise<string> {
  let path = "";
  for (let offset = 0, last = false; !last; ) {
    const piece = (await ask(from, "thread.readFile", { path: file.path, offset })) as FilePiece;
    const written = await ask(to, "thread.writeFile", { sessionId: file.sessionId, name: file.name, first: offset === 0, data: piece.data });
    path = (written as { path: string }).path;
    offset += Buffer.byteLength(piece.data, "base64");
    last = piece.last;
  }
  return path;
}

async function ask(home: ThreadHome, method: string, params: unknown): Promise<unknown> {
  try {
    return await home.call(method, params);
  } catch (error) {
    if (/method not found/i.test(String(error))) throw new Error(`Update oren on ${home.name} to move threads to it or from it.`);
    throw error;
  }
}
