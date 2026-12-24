/** The live connections of WebSocket and UDP requests, by the id the panel gave each. */
import type { SocketFrame, SocketStatus } from "@oren/api-client";

import type { OpenCollection } from "./openCollection.js";
import { filledHeaders, filledUrl } from "./prepare.js";
import { fillerFor, type Fill } from "./scopes.js";
import type { RequestRef } from "./sender.js";
import { openUdp, openWebSocket, type OutgoingMessage, type SocketNews, type SocketSession } from "./socketSession.js";

export interface SocketEvent {
  readonly socketId: string;
  readonly status: SocketStatus;
  readonly frames: readonly SocketFrame[];
}

export interface SocketsDeps {
  readonly open: (root: string) => OpenCollection;
  readonly reroute: (root: string, url: string) => string;
  readonly tell: (event: SocketEvent) => void;
}

export class Sockets {
  readonly #deps: SocketsDeps;
  readonly #live = new Map<string, { readonly session: SocketSession; readonly fill: Fill }>();

  constructor(deps: SocketsDeps) {
    this.#deps = deps;
  }

  async open(socketId: string, { root, path, draft }: RequestRef): Promise<void> {
    this.close(socketId);
    const { open, reroute } = this.#deps;
    const collection = open(root);
    const scope = collection.scopeOf(await collection.get(), path);
    const fill = fillerFor(scope, draft.variables);
    const tell = (news: SocketNews) => this.#deps.tell({ socketId, ...news });
    const session =
      draft.type === "udp"
        ? openUdp(fill(draft.url), tell)
        : openWebSocket(reroute(root, filledUrl(draft, fill, "ws")), filledHeaders(scope, draft, fill), draft.socketIO, tell);
    this.#live.set(socketId, { session, fill });
  }

  send(socketId: string, message: OutgoingMessage): void {
    const live = this.#live.get(socketId);
    if (!live) throw new Error("It isn't connected.");
    live.session.send({ ...message, data: live.fill(message.data), event: live.fill(message.event) });
  }

  close(socketId: string): void {
    this.#live.get(socketId)?.session.close();
    this.#live.delete(socketId);
  }

  closeAll(): void {
    for (const socketId of this.#live.keys()) this.close(socketId);
  }
}
