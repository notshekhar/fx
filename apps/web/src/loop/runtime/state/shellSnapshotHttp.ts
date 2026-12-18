import type { OrchestrationShellSnapshot } from "@loop/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import type { PreparedConnection } from "../connection/model.ts";

/**
 * Loads the environment shell snapshot over HTTP, returning `Option.none()` when
 * it cannot be loaded (so the caller falls back to the socket-embedded snapshot).
 * Decouples the shell state machine from the underlying HTTP details and
 * keeps them out of test contexts.
 */
export class ShellSnapshotLoader extends Context.Service<
  ShellSnapshotLoader,
  {
    readonly load: (
      prepared: PreparedConnection,
    ) => Effect.Effect<Option.Option<OrchestrationShellSnapshot>>;
  }
>()("@loop/runtime/state/shellSnapshotHttp/ShellSnapshotLoader") {}

/**
 * loop's hosts serve no HTTP snapshot endpoint: the snapshot is built from
 * loop's own RPC by the handlers this client runs (handlers/), and arrives as
 * the subscription's first frame. So the loader declines at once rather than
 * asking — asking cost every connect a failed, CORS-refused request and a
 * warning before the same fallback.
 */
export const shellSnapshotLoaderLayer: Layer.Layer<ShellSnapshotLoader> = Layer.succeed(
  ShellSnapshotLoader,
  ShellSnapshotLoader.of({
    load: (_prepared: PreparedConnection) => Effect.succeed(Option.none<OrchestrationShellSnapshot>()),
  }),
);
