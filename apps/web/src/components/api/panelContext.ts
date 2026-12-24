/** What every part of the API panel can reach. */
import type { Collection } from "@oren/api-client";
import { createContext, use } from "react";

import type { WorkspaceActions } from "~/api/workspaceStore";
import { errorText } from "~/lib/errorText";

import { toastManager } from "../ui/toast";
import { stackedThreadToast } from "../ui/toastHelpers";
import type { Question } from "../workbench/QuestionDialog";

export type ApiDialog =
  /** Another collection for the project: a folder that is one, or a new one. */
  | { readonly kind: "open" | "create" }
  /** A request from a pasted cURL command, into the folder `dir`. */
  | { readonly kind: "curl"; readonly root: string; readonly dir: string }
  | { readonly kind: "environment"; readonly root: string };

export interface ApiPanelState {
  /** The project's main folder, which the collections belong to. */
  readonly project: string;
  readonly collections: readonly Collection[];
  readonly reload: () => Promise<void>;
  readonly workspace: WorkspaceActions;
  /** Asks before something that can't be undone. */
  readonly ask: (question: Question) => void;
  readonly openDialog: (dialog: ApiDialog) => void;
}

export const ApiPanelContext = createContext<ApiPanelState | null>(null);

export function useApiPanel(): ApiPanelState {
  const state = use(ApiPanelContext);
  if (!state) throw new Error("useApiPanel outside the API panel");
  return state;
}

export function useCollection(root: string): Collection | undefined {
  return useApiPanel().collections.find((collection) => collection.root === root);
}

/** Does it, and says so when it can't be done: `couldnt` finishes "Couldn't …". */
export async function attempt<T>(couldnt: string, work: () => Promise<T>): Promise<T | undefined> {
  try {
    return await work();
  } catch (cause) {
    toastManager.add(stackedThreadToast({ type: "error", title: `Couldn't ${couldnt}`, description: errorText(cause) }));
    return undefined;
  }
}
