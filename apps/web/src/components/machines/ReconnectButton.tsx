import { useNavigate } from "@tanstack/react-router";
import type { ComponentProps } from "react";

import { machineActions, type Machine } from "../../loop/machines";
import { reportSettingsError } from "../settings/settingsErrors";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";

type Variant = ComponentProps<typeof Button>["variant"];

/** Tries a machine that can't be reached again now, rather than at oren's next own try. */
export function ReconnectButton({ machine, variant = "outline" }: { machine: Machine; variant?: Variant }) {
  const connecting = machine.state === "connecting";
  const reconnect = () =>
    void machineActions.reconnect(machine.id).catch((cause: unknown) => reportSettingsError(`Couldn't reconnect to ${machine.name}`, cause));
  return (
    <Button size="xs" variant={variant} disabled={connecting} onClick={reconnect}>
      {connecting ? <Spinner className="size-3" /> : null}
      {connecting ? "Connecting…" : "Reconnect"}
    </Button>
  );
}

/** The way back to a machine from outside its settings: pairing again, where the code is typed, once it let go of this one. */
export function BackToMachineButton({ machine, variant = "outline" }: { machine: Machine; variant?: Variant }) {
  const navigate = useNavigate();
  if (machine.state !== "refused") return <ReconnectButton machine={machine} variant={variant} />;
  return (
    <Button size="xs" variant={variant} onClick={() => void navigate({ to: "/settings/machines" })}>
      Pair again
    </Button>
  );
}
