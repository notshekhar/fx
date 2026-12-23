/**
 * Which computer the sidebar shows: this one, or another one of the user's.
 *
 * Always exactly one. A project's chats and pins belong to the machine they
 * are on, and a list mixing several never said where a new chat would run.
 */
import type { EnvironmentId } from "@loop/contracts";

export interface ComputerOption {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly isThisComputer: boolean;
}

/** This computer first, then the others by name. */
export function computerOptions(input: {
  readonly environments: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly label: string;
  }>;
  readonly primaryEnvironmentId: EnvironmentId | null;
}): ComputerOption[] {
  return input.environments
    .map(({ environmentId, label }) => ({
      environmentId,
      label,
      isThisComputer: environmentId === input.primaryEnvironmentId,
    }))
    .toSorted(
      (a, b) =>
        Number(b.isThisComputer) - Number(a.isThisComputer) || a.label.localeCompare(b.label),
    );
}

/** The computer picked last, or this one when there was none or it is gone. Null before any is known. */
export function resolveComputerScope(
  stored: string | null,
  options: ReadonlyArray<ComputerOption>,
): EnvironmentId | null {
  const picked = options.find((option) => option.environmentId === stored) ?? options[0];
  return picked?.environmentId ?? null;
}
