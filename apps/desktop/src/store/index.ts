/** oren's database and the tables over it, opened together. */
import type { DatabaseSync } from "node:sqlite";

import { AgentSessions } from "./agentSessions.js";
import { ApiCollections } from "./apiCollections.js";
import { Artifacts } from "./artifacts.js";
import { Checkpoints } from "./checkpoints.js";
import { DatabaseConnections } from "./databases.js";
import { openDatabase } from "./db.js";
import { Goals } from "./goals.js";
import { InterruptedTurns } from "./interruptedTurns.js";
import { Machines } from "./machines.js";
import { McpServers } from "./mcpServers.js";
import { Messages } from "./messages.js";
import { ScheduledTasks } from "./scheduledTasks.js";
import { Sessions } from "./sessions.js";
import { Settings } from "./settings.js";
import { Usage } from "./usage.js";
import { Workflows } from "./workflows.js";

export type { AgentSessionRow } from "./agentSessions.js";
export type { ApiCollections } from "./apiCollections.js";
export type { ArtifactKind, ArtifactRow } from "./artifacts.js";
export type { CheckpointFileRow, CheckpointRow } from "./checkpoints.js";
export { ARTIFACT_KINDS } from "./artifacts.js";
export type { DatabaseConnections, DatabaseInput, DatabaseRow } from "./databases.js";
export type { GoalChange, GoalRow, GoalStatus } from "./goals.js";
export type { InterruptReason, InterruptedTurn, UsageLimitStop } from "./interruptedTurns.js";
export type { MachineRow, PairedDeviceRow } from "./machines.js";
export type { McpServerConfig, McpServerInput, McpServerRow, NameValue } from "./mcpServers.js";
export type { StoredMessage } from "./messages.js";
export type { DeliveryOutcome, DeliveryRow, RunStatus, RunTrigger, ScheduledTaskRow, SendMode, TaskFields, TaskRunRow, ThreadMode } from "./scheduledTasks.js";
export type { RunChange, StageState, WorkflowRow, WorkflowRunRow, WorkflowRunStatus } from "./workflows.js";
export type { NewSession, ProjectRow, SessionQuery, SessionRow, ThreadKind } from "./sessions.js";
export type { TurnUsage, UsageTotal } from "./usage.js";

export interface Store {
  readonly db: DatabaseSync;
  readonly sessions: Sessions;
  readonly agentSessions: AgentSessions;
  readonly messages: Messages;
  readonly settings: Settings;
  readonly usage: Usage;
  readonly machines: Machines;
  readonly mcpServers: McpServers;
  readonly databases: DatabaseConnections;
  readonly apis: ApiCollections;
  readonly artifacts: Artifacts;
  readonly checkpoints: Checkpoints;
  readonly goals: Goals;
  readonly interruptedTurns: InterruptedTurns;
  readonly scheduledTasks: ScheduledTasks;
  readonly workflows: Workflows;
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
    machines: new Machines(db, now),
    mcpServers: new McpServers(db, now),
    databases: new DatabaseConnections(db, now),
    apis: new ApiCollections(db, now),
    artifacts: new Artifacts(db, now),
    checkpoints: new Checkpoints(db),
    goals: new Goals(db, now),
    interruptedTurns: new InterruptedTurns(db, now),
    scheduledTasks: new ScheduledTasks(db, now),
    workflows: new Workflows(db, now),
  };
}
