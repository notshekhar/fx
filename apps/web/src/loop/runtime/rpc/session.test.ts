/**
 * PORTED FOR loop. Upstream's version of this file drove a fake WebSocket and
 * asserted the transport opened, closed and timed out correctly. There is no
 * WebSocket in the RPC path any more — the client is bound to handlers in this
 * process — so those assertions cannot hold, and the interesting question has
 * changed with them: not "did we dial correctly", but "does a session resolve
 * against loop without any transport at all".
 *
 * loop is faked at the one seam that exists for it, the `window.loop` desktop
 * bridge, which is also the shape the Electron shell has to implement.
 */
import { EnvironmentId } from "@loop/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";

import type { LoopEvent, LoopGitBridge, LoopHost } from "../../transport.ts";
import { PrimaryConnectionTarget, type PreparedConnection } from "../connection/model.ts";
import * as RpcSession from "./session.ts";

const CWD = "/Users/someone/project";

interface BridgeCall {
  readonly method: string;
  readonly cwd: string | undefined;
}

/** Installs a fake loop and returns the calls it received. */
function installFakeLoop(
  responses: Record<string, unknown> = {},
): { calls: BridgeCall[]; restore: () => void } {
  const calls: BridgeCall[] = [];
  // The unit project runs in node, where the app's `window` does not exist.
  // The bridge lives on `window` because that is where a preload script puts
  // it, so the test supplies just enough of one.
  const globals = globalThis as { window?: Window & typeof globalThis };
  const hadWindow = globals.window !== undefined;
  globals.window ??= globals as unknown as Window & typeof globalThis;
  const previous = window.loop;
  window.loop = {
    call(method, _params, cwd) {
      calls.push({ method, cwd });
      if (method in responses) return Promise.resolve(responses[method]);
      return Promise.reject(new Error(`unexpected loop call: ${method}`));
    },
    onEvent() {
      return () => {};
    },
    anchorCwd() {
      return Promise.resolve(CWD);
    },
  };
  return {
    calls,
    restore: () => {
      if (previous === undefined) delete window.loop;
      else window.loop = previous;
      if (!hadWindow) delete globals.window;
    },
  };
}

const connection: PreparedConnection = {
  environmentId: EnvironmentId.make("primary"),
  label: "loop",
  httpBaseUrl: "http://localhost/",
  socketUrl: "ws://localhost/ws",
  httpAuthorization: null,
  target: new PrimaryConnectionTarget({
    environmentId: EnvironmentId.make("primary"),
    label: "loop",
    httpBaseUrl: "http://localhost/",
    wsBaseUrl: "ws://localhost/",
  }),
};

const connectSession = Effect.gen(function* () {
  const factory = yield* RpcSession.make;
  return yield* factory.connect(connection);
});

describe("RpcSessionFactory", () => {
  it("resolves the config from loop, with no socket involved", async () => {
    const loop = installFakeLoop({
      "server.info": { defaults: { cwd: CWD, model: "kimi/k3" } },
      "catalog.list": [{ id: "kimi/k3", provider: "kimi", name: "K3", available: true }],
      "auth.status": { providers: ["kimi"], authorized: ["kimi"], active: "kimi" },
    });
    try {
      const config = await Effect.runPromise(
        Effect.scoped(
          connectSession.pipe(Effect.flatMap((session) => session.initialConfig)),
        ),
      );

      expect(config.cwd).toBe(CWD);
      expect(config.environment.environmentId).toBe("primary");
      expect(config.providers.map((provider) => provider.instanceId)).toEqual(["kimi"]);
      // The picker must offer loop's model, never upstream's codex default.
      expect(config.settings.textGenerationModelSelection).toEqual({
        instanceId: "kimi",
        model: "kimi/k3",
      });
      expect(loop.calls.map((call) => call.method).toSorted()).toEqual([
        "agent.commands",
        // Only for the gateway marks: a custom provider borrows the icon of
        // the API it speaks, and this is the one call that reports which.
        "auth.providers",
        "auth.status",
        "catalog.list",
        "keybindings.get",
        "server.info",
        // Settings → Skills: each agent's `$` menu.
        "skills.list",
      ]);
    } finally {
      loop.restore();
    }
  });

  it("is ready as soon as it is connected, because there is nothing to dial", async () => {
    const loop = installFakeLoop({
      "server.info": {},
      "catalog.list": [],
      "auth.status": {},
    });
    try {
      await Effect.runPromise(
        Effect.scoped(connectSession.pipe(Effect.flatMap((session) => session.ready))),
      );
    } finally {
      loop.restore();
    }
  });

  it("probes without reaching for the network", async () => {
    const loop = installFakeLoop({
      "server.info": {},
      "catalog.list": [],
      "auth.status": {},
    });
    try {
      await Effect.runPromise(
        Effect.scoped(connectSession.pipe(Effect.flatMap((session) => session.probe))),
      );
    } finally {
      loop.restore();
    }
  });

  it("still produces a usable config when loop answers nothing", async () => {
    // Every input is best-effort: a loop that is up but has no catalog and no
    // credentials must still render an app, not a connection failure.
    const loop = installFakeLoop();
    try {
      const config = await Effect.runPromise(
        Effect.scoped(
          connectSession.pipe(Effect.flatMap((session) => session.initialConfig)),
        ),
      );
      expect(config.providers).toEqual([]);
      expect(config.environment.serverVersion.length).toBeGreaterThan(0);
    } finally {
      loop.restore();
    }
  });

  it("keeps its subscriptions when one call throws, as calls to an offline machine do", async () => {
    // Live turns also listen to the page's own host.
    const page = installFakeLoop();
    let emit: (event: LoopEvent) => void = () => {};
    const offline = () => Promise.reject(new Error("studio is offline"));
    const studio: LoopHost = {
      id: "studio",
      call: <T>(method: string) => Promise.resolve((method === "session.list" || method === "session.projects" ? [] : {}) as T),
      onEvent: (listener) => {
        emit = listener;
        return () => {};
      },
      onConnectionChange: () => () => {},
      filesystem: () => null,
      pty: () => null,
      git: () => ({ status: offline }) as unknown as LoopGitBridge,
      shell: () => null,
      sourceControl: () => null,
    };
    const received = Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const { client } = yield* connectSession;
          const listed = yield* Deferred.make<void>();
          const items = yield* client["orchestration.subscribeShell"]({}).pipe(
            Stream.tap(({ kind }) => (kind === "synchronized" ? Deferred.succeed(listed, undefined) : Effect.void)),
            Stream.take(3),
            Stream.runCollect,
            Effect.forkScoped,
          );
          yield* Deferred.await(listed);
          expect((yield* Effect.exit(client["vcs.refreshStatus"]({ cwd: CWD })))._tag).toBe("Failure");
          // Said until heard: the list starts listening a moment after its first page.
          yield* Effect.sync(() => emit({ sessionId: "s", seq: 0, part: { type: "session-status", data: { change: "created" } } })).pipe(
            Effect.andThen(Effect.sleep("20 millis")),
            Effect.forever,
            Effect.forkScoped,
          );
          return (yield* Fiber.join(items)).map(({ kind }) => kind);
        }),
      ).pipe(Effect.provideService(RpcSession.LoopHostResolver, { resolve: () => Effect.succeed(studio) }), Effect.timeout("2 seconds")),
    ).finally(page.restore);
    expect(await received).toEqual(["snapshot", "synchronized", "snapshot"]);
  });
});
