/** Who oren is to the renderer: its protocol, its methods and its defaults. */
import { DEFAULT_MODEL, modelId } from "../agentOptions.js";
import type { CoreDeps, HandlerTable } from "./table.js";

/** loop's protocol version; the renderer only checks the major. */
const PROTOCOL: readonly [number, number] = [1, 4];
const DEFAULT_AGENT = "claude-code";
/** Claude Code's own default effort. */
const DEFAULT_THINKING = "high";

export function serverHandlers(deps: CoreDeps, methods: () => string[]): HandlerTable {
  return {
    hello: () => ({ protocol: PROTOCOL, capabilities: [] }),
    "server.info": () => {
      const model = deps.store.settings.get<string>("defaultModel") ?? modelId(DEFAULT_AGENT, DEFAULT_MODEL);
      return {
        protocol: PROTOCOL,
        methods: methods(),
        defaults: {
          model,
          provider: model.split("/")[0],
          cwd: deps.homeCwd,
          thinking: deps.store.settings.get<string>("defaultThinking") ?? DEFAULT_THINKING,
        },
      };
    },
  };
}
