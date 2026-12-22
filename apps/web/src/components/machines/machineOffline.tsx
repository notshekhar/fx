/** What a thread says while the machine it runs on can't be reached. */
import type { EnvironmentConnectionPresentation } from "@loop/runtime/connection";
import { WifiOffIcon } from "lucide-react";

import type { Machine } from "../../loop/machines";
import type { ComposerBannerStackItem } from "../chat/ComposerBannerStack";
import { Button } from "../ui/button";

/**
 * A machine's environment always reads as connected, as its saved copies
 * answer for it; this is whether the machine itself does. Null while it does.
 */
export function machineConnection(machine: Machine | null): EnvironmentConnectionPresentation | null {
  switch (machine?.state) {
    case "connecting":
      return { phase: "connecting", error: null, traceId: null };
    case "offline":
      return { phase: "offline", error: null, traceId: null };
    case "refused":
      return { phase: "error", error: refusedText(machine), traceId: null };
    case "outdated":
      return { phase: "error", error: outdatedText(machine), traceId: null };
    default:
      return null;
  }
}

const refusedText = ({ name }: Machine) => `${name} no longer lets this machine in.`;
const outdatedText = ({ name }: Machine) => `${name} runs another version of oren.`;

export function machineBannerItem(machine: Machine, onPairAgain: () => void): ComposerBannerStackItem {
  const base = { id: `machine-offline:${machine.id}`, icon: <WifiOffIcon /> };
  if (machine.state === "refused") {
    return {
      ...base,
      variant: "error",
      title: refusedText(machine),
      description: "Pair with it again to carry on here.",
      actions: (
        <Button size="xs" onClick={onPairAgain}>
          Pair again
        </Button>
      ),
    };
  }
  if (machine.state === "outdated") {
    return { ...base, variant: "error", title: outdatedText(machine), description: "Update oren on both machines to carry on here." };
  }
  return {
    ...base,
    variant: "default",
    title: machine.state === "connecting" ? `Connecting to ${machine.name}…` : `${machine.name} is offline`,
    description: "You can read this thread. Sending works again once it's back.",
  };
}
