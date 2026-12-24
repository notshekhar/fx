/** What every part of the database panel can reach. */
import { createContext, use } from "react";

import type { DatabaseConnection } from "~/loop/databases";

import type { Question } from "../workbench/QuestionDialog";

export interface DatabasePanelState {
  readonly connections: readonly DatabaseConnection[];
  /** Asks before something that can't be undone. */
  readonly ask: (question: Question) => void;
  /** Opens the dialog for a connection, or for a new one. */
  readonly editConnection: (connection: DatabaseConnection | null) => void;
}

export const DatabasePanelContext = createContext<DatabasePanelState | null>(null);

export function useDatabasePanel(): DatabasePanelState {
  const state = use(DatabasePanelContext);
  if (!state) throw new Error("useDatabasePanel outside the database panel");
  return state;
}
