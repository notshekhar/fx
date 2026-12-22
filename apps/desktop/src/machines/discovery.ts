/** Asking another machine whether it runs oren, and pairing with it. */
import {
  canWorkWith,
  MACHINE_PATH,
  PAIR_PATH,
  versionProblem,
  type MachineIdentity,
  type PairAnswer,
  type PairRequest,
} from "./protocol.js";
import type { TailnetRoute } from "./tailnet.js";

/** A phone or a server on the tailnet has no oren, and may drop the request rather than refuse it. */
const PROBE_TIMEOUT_MS = 4_000;
const PAIR_TIMEOUT_MS = 15_000;

/** Who answers there; null when it isn't an oren sharing itself. */
export async function probeMachine(route: TailnetRoute): Promise<MachineIdentity | null> {
  try {
    const response = await fetch(`${route.baseUrl}${MACHINE_PATH}`, { headers: route.headers, signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    return response.ok ? ((await response.json()) as MachineIdentity) : null;
  } catch {
    return null;
  }
}

export async function requestPairing(route: TailnetRoute, request: PairRequest): Promise<PairAnswer> {
  const identity = await probeMachine(route);
  if (!identity) throw new Error("oren isn't shared on that machine. Turn on sharing there first.");
  if (!canWorkWith(identity)) throw new Error(versionProblem(identity));
  const response = await fetch(`${route.baseUrl}${PAIR_PATH}`, {
    method: "POST",
    headers: { ...route.headers, "content-type": "application/json" },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(PAIR_TIMEOUT_MS),
  });
  const answer = (await response.json()) as PairAnswer | { readonly error: string };
  if ("error" in answer) throw new Error(answer.error);
  return answer;
}
