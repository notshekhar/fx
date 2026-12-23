/** When connections open and close, over faked ones. */
import { describe, expect, test } from "bun:test";

import { openStore } from "../store/index.js";
import type { DatabaseSession, TransactionState } from "./session.js";
import { DatabaseSessions } from "./sessions.js";

const CONFIG = { title: "Shop", type: "mysql", host: "h", port: 1, database: "d", user: "u", password: "", ssl: false, agentAccess: "read" } as const;

function setUp(transaction: TransactionState = "none") {
  const opened: { closed: boolean }[] = [];
  const store = openStore(":memory:");
  store.databases.add("a", CONFIG);
  store.databases.add("b", CONFIG);
  const open = async (): Promise<DatabaseSession> => {
    const session = { closed: false, run: async () => [], transaction: async () => transaction, takeNotices: () => [], cancel: async () => undefined, close: () => void (session.closed = true) };
    opened.push(session);
    return session;
  };
  return { opened, sessions: new DatabaseSessions(store.databases, { postgres: open, mysql: open, redshift: open, sqlite: open }, 20) };
}

const nothing = async () => undefined;

describe("DatabaseSessions", () => {
  test("work on one session runs one piece at a time, on one connection", async () => {
    const { opened, sessions } = setUp();
    const log: string[] = [];
    const piece = (name: string) => async () => {
      log.push(`${name} starts`);
      await new Promise((resolve) => setTimeout(resolve, 5));
      log.push(`${name} ends`);
    };
    await Promise.all([sessions.use("tab", "a", piece("one")), sessions.use("tab", "a", piece("two"))]);
    expect(log).toEqual(["one starts", "one ends", "two starts", "two ends"]);
    expect(opened).toHaveLength(1);
  });

  test("a tab moved to another database, or whose login changed, leaves the old connection", async () => {
    const { opened, sessions } = setUp();
    await sessions.use("tab", "a", nothing);
    await sessions.use("tab", "b", nothing);
    sessions.closeConnection("b");
    await new Promise((resolve) => setTimeout(resolve, 1));
    expect(opened.map(({ closed }) => closed)).toEqual([true, true]);
    await expect(sessions.use("tab", "gone", nothing)).rejects.toThrow("removed");
  });

  test("an idle connection closes, unless a transaction is open on it", async () => {
    const idle = setUp();
    await idle.sessions.use("tab", "a", nothing);
    const busy = setUp("open");
    await busy.sessions.use("tab", "a", nothing);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(idle.opened[0]!.closed).toBe(true);
    expect(busy.opened[0]!.closed).toBe(false);
  });
});
