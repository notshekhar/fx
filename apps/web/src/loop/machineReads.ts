/**
 * Reads of the machine oren shows. One that fails because the machine isn't
 * connected yet, as in the first moments after a start, is made up for when it
 * is; so is whatever changed there while it was away.
 */
import { useEffect } from "react";

import { currentMachineId } from "./currentMachine";
import { onMachineOnline } from "./machines";

/** Reads now, and again each time the machine shown comes online. Returns a stop. */
export function readFromMachine(read: () => unknown): () => void {
  const stop = onMachineOnline((machineId) => {
    if (machineId === currentMachineId()) read();
  });
  read();
  return stop;
}

/** `readFromMachine` for as long as the component is there; a new `read` starts it over. */
export function useMachineRead(read: () => unknown): void {
  useEffect(() => readFromMachine(read), [read]);
}
