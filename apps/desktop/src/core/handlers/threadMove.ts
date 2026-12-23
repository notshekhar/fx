/**
 * One end of a thread's move between machines (machines/moveThread.ts calls
 * these on both): packing it and reading its files here, or writing them and
 * unpacking it.
 */
import { filesNamedIn, packThread, readPiece, threadFamily, unpackThread, type UnpackRequest } from "../threadMove.js";
import { requireString, type CoreDeps, type HandlerTable } from "./table.js";

export function threadMoveHandlers({ store, live, turns, messageImages }: CoreDeps): HandlerTable {
  return {
    "thread.pack": (params) => {
      const id = requireString(params, "sessionId");
      if (threadFamily(store, id).some((member) => turns.running(member))) {
        throw new Error("It is still working. Stop it, or wait until it is done, and move it then.");
      }
      return packThread(store, messageImages, id);
    },
    "thread.filesIn": (params) => filesNamedIn(requireString(params, "text")),
    "thread.readFile": (params) => readPiece(requireString(params, "path"), Number(params["offset"] ?? 0)),
    /** `sessionId` is the one the thread will be unpacked as. */
    "thread.writeFile": (params) => ({
      path: messageImages.keepPiece(requireString(params, "sessionId"), requireString(params, "name"), {
        bytes: Buffer.from(String(params["data"] ?? ""), "base64"),
        first: params["first"] === true,
      }),
    }),
    "thread.unpack": (params) => {
      const ids = unpackThread(store, params as unknown as UnpackRequest);
      for (const id of ids) live.status(id, "created");
      return { sessionId: ids[0]! };
    },
    /** Files written for a thread that never came. */
    "thread.dropFiles": (params) => {
      const id = requireString(params, "sessionId");
      if (!store.sessions.get(id)) messageImages.forget(id);
      return { ok: true };
    },
  };
}
