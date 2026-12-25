/** What is drawn from the machine oren is on: a page, or a part of one. */
import { WifiOffIcon } from "lucide-react";
import { Fragment, type ReactNode, useRef } from "react";

import { useCurrentMachineId, usePickedMachine } from "../../loop/currentMachine";
import { useMachine, useMachinesStatus, type Machine } from "../../loop/machines";
import { loopMachines } from "../../loop/transport";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "../ui/empty";
import { BackToMachineButton } from "./ReconnectButton";

/** Starts over on another machine, so nothing of the last one is left showing. */
export function PerMachine({ children }: { children: ReactNode }) {
  return <Fragment key={useCurrentMachineId()}>{children}</Fragment>;
}

/** False for the moment after a start in which it isn't known which machine was picked. */
function useMachineKnown(): boolean {
  const picked = usePickedMachine();
  const status = useMachinesStatus();
  return picked === null || status !== null || loopMachines() === null;
}

/** `PerMachine`, for what needs the machine to answer: says so while it can't be reached. */
export function MachineView({ children }: { children: ReactNode }) {
  const known = useMachineKnown();
  const machine = useMachine(useCurrentMachineId());
  if (!known) return null;
  return (
    <PerMachine>
      {machine ? <OtherMachineView machine={machine}>{children}</OtherMachineView> : children}
    </PerMachine>
  );
}

function OtherMachineView({ machine, children }: { machine: Machine; children: ReactNode }) {
  const online = machine.state === "online";
  const wasOnline = useRef(online);
  if (online) wasOnline.current = true;
  if (!wasOnline.current) return <Unreachable machine={machine} />;
  // A dropped connection may be back in a second: what is being typed here stays.
  return (
    <>
      {online ? null : (
        <p className="flex shrink-0 items-center justify-center gap-1.5 border-border/60 border-b bg-muted/40 px-4 py-1.5 text-muted-foreground text-xs" role="status">
          <WifiOffIcon aria-hidden className="size-3.5" />
          {unreachableText(machine).title}. Changes can't be made until it's back.
          <BackToMachineButton machine={machine} variant="ghost" />
        </p>
      )}
      {children}
    </>
  );
}

function Unreachable({ machine }: { machine: Machine }) {
  const { title, help } = unreachableText(machine);
  return (
    <Empty className="flex-1" role="status">
      <EmptyHeader>
        <WifiOffIcon aria-hidden className="mb-3 size-6 text-muted-foreground" />
        <EmptyTitle className="text-base text-foreground">{title}</EmptyTitle>
        <EmptyDescription className="mt-1 text-muted-foreground text-sm">{help}</EmptyDescription>
      </EmptyHeader>
      <BackToMachineButton machine={machine} />
    </Empty>
  );
}

function unreachableText({ name, state }: Machine): { title: string; help: string } {
  switch (state) {
    case "connecting":
      return { title: `Connecting to ${name}`, help: "This shows once it answers." };
    case "refused":
      return { title: `${name} no longer lets this machine in`, help: "Pair with it again to carry on here." };
    case "outdated":
      return { title: `${name} runs another version of oren`, help: "Update oren on both machines." };
    default:
      return { title: `${name} is offline`, help: "This shows again once it's awake with oren open." };
  }
}
