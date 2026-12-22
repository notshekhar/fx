import { expect, test } from "bun:test";

import { openStore } from "./index.js";
import { copiedUpTo, readThread, writeThread } from "./threadCopy.js";

const SESSION = "s";

function storeWith(...messages: string[]) {
  const { db } = openStore(":memory:");
  db.exec(`INSERT INTO sessions (id, cwd, provider, model, created_at, updated_at) VALUES ('${SESSION}', '/w', 'p', 'm', 1, 1)`);
  messages.forEach((id, at) => add(db, id, at + 1));
  return db;
}

type Db = ReturnType<typeof storeWith>;

function add(db: Db, id: string, at: number): void {
  db.prepare("INSERT INTO messages (session_id, id, ord, role, format, body, created_at, updated_at) VALUES (?, ?, ?, 'user', 1, '[]', ?, ?)").run(SESSION, id, at, at, at);
}

const idsIn = (db: Db) => (db.prepare("SELECT id FROM messages ORDER BY ord").all() as { id: string }[]).map(({ id }) => id);

test("a copy takes only what changed since, and then matches", () => {
  const there = storeWith("a", "b");
  const here = openStore(":memory:").db;
  expect(writeThread(here, readThread(there, SESSION)!)).toBe(true);
  add(there, "c", 3);
  const news = readThread(there, SESSION, copiedUpTo(here, SESSION))!;
  expect(news.messages.map(({ id }) => id)).toEqual(["b", "c"]);
  expect(writeThread(here, news)).toBe(true);
  expect(idsIn(here)).toEqual(["a", "b", "c"]);
});

test("a rewind there shows as a copy that doesn't match, and the whole thread puts it right", () => {
  const there = storeWith("a", "b", "c");
  const here = openStore(":memory:").db;
  writeThread(here, readThread(there, SESSION)!);
  there.exec("DELETE FROM messages WHERE id <> 'a'");
  add(there, "d", 4);
  add(there, "e", 5);
  expect(writeThread(here, readThread(there, SESSION, copiedUpTo(here, SESSION))!)).toBe(false);
  expect(writeThread(here, readThread(there, SESSION)!)).toBe(true);
  expect(idsIn(here)).toEqual(["a", "d", "e"]);
});
