/** The variables the editors below can use. */
import type { KnownVariables, Variable } from "@oren/api-client";
import { createContext, useMemo } from "react";


export const VariablesContext = createContext<KnownVariables>(null);

/** By name, where the first of a name is the one that counts. */
export function useKnownVariables(variables: readonly Variable[] | null): KnownVariables {
  return useMemo(() => variables && new Map(variables.toReversed().map((variable) => [variable.name, variable])), [variables]);
}
