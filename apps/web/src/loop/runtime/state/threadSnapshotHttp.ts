import type { OrchestrationThreadDetailSnapshot, ThreadId } from "@loop/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import type { PreparedConnection } from "../connection/model.ts";

/**
 * Loads a thread's detail snapshot over HTTP, returning `Option.none()` when it
 * cannot be loaded (so the caller falls back to the socket-embedded snapshot).
 * Decouples the thread state machine from the underlying HTTP details and
 * keeps them out of test contexts.
 */
export class ThreadSnapshotLoader extends Context.Service<
  ThreadSnapshotLoader,
  {
    readonly load: (
      prepared: PreparedConnection,
      threadId: ThreadId,
    ) => Effect.Effect<Option.Option<OrchestrationThreadDetailSnapshot>>;
  }
>()("@loop/runtime/state/threadSnapshotHttp/ThreadSnapshotLoader") {}

/**
 * loop's hosts serve no HTTP snapshot endpoint: the snapshot is built from
 * loop's own RPC by the handlers this client runs (handlers/), and arrives as
 * the subscription's first frame. So the loader declines at once rather than
 * asking — asking cost every connect a failed, CORS-refused request and a
 * warning before the same fallback.
 */
export const threadSnapshotLoaderLayer: Layer.Layer<ThreadSnapshotLoader> = Layer.succeed(
  ThreadSnapshotLoader,
  ThreadSnapshotLoader.of({
    load: (_prepared: PreparedConnection, _threadId: ThreadId) => Effect.succeed(Option.none<OrchestrationThreadDetailSnapshot>()),
  }),
);
