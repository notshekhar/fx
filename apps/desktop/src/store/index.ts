/** fx's database and the tables over it, opened together. */
import type { DatabaseSync } from "node:sqlite";

import { AgentSessions } from "./agentSessions.js";
import { Artifacts } from "./artifacts.js";
import { openDatabase } from "./db.js";
import { McpServers } from "./mcpServers.js";
import { Messages } from "./messages.js";
import { Sessions } from "./sessions.js";
import { Settings } from "./settings.js";
import { Usage } from "./usage.js";

export type { AgentSessionRow } from "./agentSessions.js";
export type { ArtifactKind, ArtifactRow } from "./artifacts.js";
export { ARTIFACT_KINDS } from "./artifacts.js";
export type { McpServerConfig, McpServerInput, McpServerRow, NameValue } from "./mcpServers.js";
export type { StoredMessage } from "./messages.js";
export type { NewSession, ProjectRow, SessionQuery, SessionRow, ThreadKind } from "./sessions.js";
export type { TurnUsage, UsageTotal } from "./usage.js";

export interface Store {
  readonly db: DatabaseSync;
  readonly sessions: Sessions;
  readonly agentSessions: AgentSessions;
  readonly messages: Messages;
  readonly settings: Settings;
  readonly usage: Usage;
  readonly mcpServers: McpServers;
  readonly artifacts: Artifacts;
}

export function openStore(path: string, now: () => number = Date.now): Store {
  const db = openDatabase(path);
  return {
    db,
    sessions: new Sessions(db, now),
    agentSessions: new AgentSessions(db),
    messages: new Messages(db, now),
    settings: new Settings(db),
    usage: new Usage(db, now),
    mcpServers: new McpServers(db, now),
    artifacts: new Artifacts(db, now),
  };
}
