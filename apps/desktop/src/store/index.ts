/** fx's database and the tables over it, opened together. */
import type { DatabaseSync } from "node:sqlite";

import { openDatabase } from "./db.js";
import { Messages } from "./messages.js";
import { Sessions } from "./sessions.js";
import { Settings } from "./settings.js";
import { Usage } from "./usage.js";

export type { StoredMessage } from "./messages.js";
export type { NewSession, ProjectRow, SessionQuery, SessionRow } from "./sessions.js";
export type { TurnUsage, UsageTotal } from "./usage.js";

export interface Store {
  readonly db: DatabaseSync;
  readonly sessions: Sessions;
  readonly messages: Messages;
  readonly settings: Settings;
  readonly usage: Usage;
}

export function openStore(path: string, now: () => number = Date.now): Store {
  const db = openDatabase(path);
  return {
    db,
    sessions: new Sessions(db, now),
    messages: new Messages(db, now),
    settings: new Settings(db),
    usage: new Usage(db, now),
  };
}
