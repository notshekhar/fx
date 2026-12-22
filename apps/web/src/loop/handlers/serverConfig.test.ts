import { describe, expect, it } from "vitest";

import {
  modeDescriptors,
  effortDescriptors,
  serverConfigFingerprint,
  toProviders,
} from "./serverConfig.ts";

/**
 * The config is polled, so the fingerprint decides what counts as news. Too
 * loose and every atom hanging off the config churns on a timer; too tight and
 * a provider authenticated in the terminal never reaches the app — which is
 * exactly how the list came to be frozen at connect time.
 */
const config = (providers: unknown[], selection: unknown = { instanceId: "kimi", model: "kimi/k3" }) => ({
  providers,
  settings: { textGenerationModelSelection: selection },
});

describe("what counts as an environment change", () => {
  const provider = (instanceId: string, status: string, models = 1) => ({
    instanceId,
    status,
    models: Array.from({ length: models }, (_, index) => ({ slug: `${instanceId}/m${index}` })),
  });

  it("is stable when nothing moved", () => {
    const a = config([provider("kimi", "ready")]);
    const b = config([provider("kimi", "ready")]);
    expect(serverConfigFingerprint(a)).toBe(serverConfigFingerprint(b));
  });

  it("notices a provider becoming authenticated", () => {
    expect(serverConfigFingerprint(config([provider("xai", "disabled")]))).not.toBe(
      serverConfigFingerprint(config([provider("xai", "ready")])),
    );
  });

  it("notices a provider appearing", () => {
    expect(serverConfigFingerprint(config([provider("kimi", "ready")]))).not.toBe(
      serverConfigFingerprint(config([provider("kimi", "ready"), provider("xai", "ready")])),
    );
  });

  it("notices a provider's models changing", () => {
    expect(serverConfigFingerprint(config([provider("kimi", "ready", 1)]))).not.toBe(
      serverConfigFingerprint(config([provider("kimi", "ready", 4)])),
    );
  });

  it("notices a model renamed in place by an agent update", () => {
    const named = (name: string) =>
      config([{ instanceId: "claude-code", status: "ready", models: [{ slug: "claude-code/opus", name }] }]);
    expect(serverConfigFingerprint(named("Opus 5.5"))).not.toBe(
      serverConfigFingerprint(named("Opus 5.6")),
    );
  });

  it("notices the default model changing", () => {
    expect(serverConfigFingerprint(config([provider("kimi", "ready")]))).not.toBe(
      serverConfigFingerprint(
        config([provider("kimi", "ready")], { instanceId: "xai", model: "xai/composer-2.5" }),
      ),
    );
  });

  it("notices the thinking level changing", () => {
    const withThinking = (level: string) =>
      config([
        {
          instanceId: "anthropic",
          status: "ready",
          models: [
            { slug: "anthropic/opus", capabilities: { optionDescriptors: effortDescriptors(reasoningModel, level) } },
          ],
        },
      ]);
    expect(serverConfigFingerprint(withThinking("off"))).not.toBe(
      serverConfigFingerprint(withThinking("high")),
    );
  });

  it("survives a config it cannot read", () => {
    expect(serverConfigFingerprint(null)).toBe("");
    expect(serverConfigFingerprint({})).toBe(JSON.stringify([[], null]));
  });
});

/**
 * The composer's TraitsPicker draws entirely from `optionDescriptors` and
 * renders nothing when a model declares none — which is why loop had no
 * effort control at all. `dispatch.ts` `thinkingLevelOf` is the other half:
 * it turns the selection back into `session.send`'s `thinking`.
 */
const reasoningModel = { id: "anthropic/opus", provider: "anthropic", reasoning: true };

describe("the effort control loop offers", () => {
  it("offers loop's six thinking levels on a reasoning model", () => {
    const [descriptor] = effortDescriptors(reasoningModel, "off") as {
      id: string;
      type: string;
      options: { id: string }[];
    }[];
    expect(descriptor?.id).toBe("reasoningEffort");
    expect(descriptor?.type).toBe("select");
    expect(descriptor?.options.map((option) => option.id)).toEqual([
      "off",
      "minimal",
      "low",
      "medium",
      "high",
      "xhigh",
    ]);
  });

  it("starts on loop's own thinking level, so an untouched picker changes nothing", () => {
    const [descriptor] = effortDescriptors(reasoningModel, "medium") as { currentValue: string }[];
    expect(descriptor?.currentValue).toBe("medium");
  });

  it("offers nothing on a model that cannot reason", () => {
    // The terminal answers "current model does not support thinking" rather
    // than offering levels the provider would ignore.
    expect(effortDescriptors({ id: "xai/composer-2.5", provider: "xai" }, "high")).toEqual([]);
    expect(
      effortDescriptors({ id: "xai/grok-3", provider: "xai", reasoning: false }, "high"),
    ).toEqual([]);
  });
});

/**
 * The agent's modes ride the `agent` option slot. Its descriptor is what keeps
 * a chosen mode alive through dispatch: `composerProviderState` rebuilds a
 * turn's options from the descriptors and drops anything undeclared.
 */
describe("an agent's slash commands", () => {
  it("reach the composer's / menu, trimmed, with their input hint", () => {
    const [provider] = toProviders(
      [{ id: "claude-code/opus", provider: "claude-code" }],
      { providers: ["claude-code"] },
      null,
      "2026-12-18T00:00:00.000Z",
      "off",
      { "claude-code": [{ name: "compact", description: " Summarise the conversation ", input: { hint: "focus" } }, { name: " " }] },
    ) as { slashCommands: unknown[] }[];
    expect(provider?.slashCommands).toEqual([
      { name: "compact", description: "Summarise the conversation", input: { hint: "focus" } },
    ]);
  });
});

describe("the mode control oren offers", () => {
  const ids = (descriptors: readonly unknown[]) =>
    (descriptors as { options: { id: string; label: string; isDefault?: boolean }[] }[])[0]?.options;
  const claude = {
    id: "claude-code/opus",
    provider: "claude-code",
    modes: [
      { id: "mode:default", name: "Manual" },
      { id: "mode:plan", name: "Plan" },
      { id: "mode:auto", name: "Auto" },
    ],
    currentMode: "mode:auto",
  };

  it("declares the agent's modes as the agent descriptor, its current mode the default", () => {
    const [descriptor] = modeDescriptors(claude) as { id: string; label: string }[];
    expect(descriptor).toMatchObject({ id: "agent", label: "Mode" });
    expect(ids(modeDescriptors(claude))).toEqual([
      { id: "mode:default", label: "Manual" },
      { id: "mode:plan", label: "Plan" },
      { id: "mode:auto", label: "Auto", isDefault: true },
    ]);
  });

  it("offers nothing for an agent with fewer than two modes", () => {
    expect(modeDescriptors({ id: "x/y", provider: "x" })).toEqual([]);
    expect(modeDescriptors({ ...claude, modes: [{ id: "mode:only", name: "Only" }] })).toEqual([]);
  });

  it("notices a session reporting new modes", () => {
    const withModes = (modes: { id: string; name: string }[]) =>
      config([
        {
          instanceId: "claude-code",
          status: "ready",
          models: [{ slug: "claude-code/opus", capabilities: { optionDescriptors: modeDescriptors({ ...claude, modes }) } }],
        },
      ]);
    expect(serverConfigFingerprint(withModes(claude.modes.slice(0, 2)))).not.toBe(
      serverConfigFingerprint(withModes(claude.modes)),
    );
  });
});

/**
 * MEASURED against a live `loop rpc`: `auth.status` answers
 * `providers: ["kimi", "custom:pronto-gpt"]` with
 * `authorized: ["kimi"]` — a custom gateway carries its credential in its own
 * config, so it is never in the auth store's list. Reading readiness off
 * `authorized` marked every gateway "disabled", and the composer's picker
 * drops a non-ready instance's models, so the gateway was visible and
 * unpickable.
 */
describe("which providers a turn can start on", () => {
  const model = (provider: string, id: string) => ({ id, provider });
  const providerAt = (providers: readonly unknown[], instanceId: string) =>
    providers.find(
      (entry) => (entry as { instanceId: string }).instanceId === instanceId,
    ) as { status: string; models: unknown[] } | undefined;

  const built = (auth: { providers?: string[]; authorized?: string[] }) =>
    toProviders(
      [model("kimi", "kimi/k3"), model("custom:pronto-gpt", "custom:pronto-gpt/gpt-5.6-luna")],
      auth,
      null,
      "2026-08-09T00:00:00.000Z",
      "off",
      {},
    );

  it("marks a custom gateway ready even though it holds no auth-store entry", () => {
    const providers = built({
      providers: ["kimi", "custom:pronto-gpt"],
      authorized: ["kimi"],
    });
    expect(providerAt(providers, "custom__pronto-gpt")?.status).toBe("ready");
    expect(providerAt(providers, "custom__pronto-gpt")?.models).toHaveLength(1);
  });

  it("still marks a provider with no credential anywhere as disabled", () => {
    const providers = built({ providers: ["kimi"], authorized: ["kimi"] });
    expect(providerAt(providers, "custom__pronto-gpt")?.status).toBe("disabled");
    expect(providerAt(providers, "kimi")?.status).toBe("ready");
  });
});

describe("an account of an agent", () => {
  it("is another instance of that agent's driver, under its own name", () => {
    const providers = toProviders(
      [
        { id: "claude-code/opus", provider: "claude-code" },
        {
          id: "claude-code--work/opus",
          provider: "claude-code--work",
          providerName: "Claude Code · Work",
          providerKind: "claude-code",
        },
      ],
      { providers: ["claude-code", "claude-code--work"] },
      null,
      "2026-12-19T00:00:00.000Z",
      "off",
      {},
    ) as { instanceId: string; driver: string }[];
    expect(providers.map(({ instanceId, driver }) => ({ instanceId, driver }))).toEqual([
      { instanceId: "claude-code", driver: "claude-code" },
      { instanceId: "claude-code--work", driver: "claude-code" },
    ]);
  });
});
