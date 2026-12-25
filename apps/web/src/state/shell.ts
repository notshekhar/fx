import { AVAILABLE_CONNECTION_STATE } from "@loop/runtime/connection";
import {
  createEnvironmentShellAtoms,
  createEnvironmentSnapshotAtom,
  createShellEnvironmentAtoms,
} from "@loop/runtime/state/shell";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";

import { environmentCatalog } from "../connection/catalog";
import { connectionAtomRuntime } from "../connection/runtime";
import { shellsBootstrapped } from "./shellBootstrap";

export const shellEnvironment = createShellEnvironmentAtoms(connectionAtomRuntime);
export const environmentShell = createEnvironmentShellAtoms(connectionAtomRuntime);
export const environmentSnapshotAtom = createEnvironmentSnapshotAtom(environmentShell.stateAtom);
export const allEnvironmentShellsBootstrappedAtom = Atom.make((get) => {
  const catalog = AsyncResult.value(get(environmentCatalog.catalogAtom));
  if (Option.isNone(catalog)) {
    return false;
  }
  return shellsBootstrapped(
    Array.from(catalog.value.entries.keys(), (environmentId) => ({
      hasSnapshot: Option.isSome(get(environmentShell.stateValueAtom(environmentId)).snapshot),
      connection: Option.getOrElse(
        AsyncResult.value(get(environmentCatalog.stateAtom(environmentId))),
        () => AVAILABLE_CONNECTION_STATE,
      ),
    })),
  );
}).pipe(Atom.withLabel("web-all-environment-shells-bootstrapped"));
