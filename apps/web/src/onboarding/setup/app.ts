/** All the onboarding page asks of oren, small enough to be faked in a test. */
import type { AgentRow, SignInStarted } from "../../loop/agents";
import { desktopBridge, type LoopOnboardingBridge } from "../../loop/transport/desktopBridge";

export interface OnboardingApp {
  agents(): Promise<readonly AgentRow[]>;
  /** Switches the agent on and gets it ready, downloading its program first when it has none. */
  prepare(agentId: string): Promise<AgentRow>;
  disable(agentId: string): Promise<unknown>;
  signIn(agentId: string, methodId: string): Promise<SignInStarted>;
  onAgentsChanged(listener: () => void): void;
  readonly shell: LoopOnboardingBridge;
}

/**
 * oren over the preload's bridge. Not `loopCall`: its machine routing brings in most of the app.
 * In a replay no agent is switched off: the person set those up long ago.
 */
export function desktopApp({ isReplay }: { readonly isReplay: boolean }): OnboardingApp {
  const bridge = desktopBridge();
  if (!bridge?.onboarding) throw new Error("oren's story is told by the desktop app.");
  const call = <T>(method: string, params: object): Promise<T> => bridge.call(method, params, undefined) as Promise<T>;
  return {
    shell: bridge.onboarding,
    agents: () => call("agents.list", { check: false }),
    prepare: async (agentId) => {
      await call("agents.setEnabled", { agentId, enabled: true });
      return call<AgentRow>("agents.refresh", { agentId });
    },
    disable: async (agentId) => isReplay || call("agents.setEnabled", { agentId, enabled: false }),
    signIn: (agentId, methodId) => call("agents.signIn", { agentId, methodId, inOren: false }),
    onAgentsChanged: (listener) =>
      void bridge.onEvent(({ part }) => {
        if ((part as { type?: unknown } | null)?.type === "agents") listener();
      }),
  };
}
