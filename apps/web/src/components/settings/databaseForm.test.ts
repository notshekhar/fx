import { describe, expect, it } from "vitest";

import { EMPTY_DATABASE_FORM, formFromConnection, inputFromForm, validateDatabaseForm, withFile, withType } from "./databaseForm";

const FILLED = { ...EMPTY_DATABASE_FORM, title: "Shop", host: " db.local ", database: "shop", user: "reader", password: " p w " };

describe("the database form", () => {
  it("moves the usual port along with the type, and keeps one the person typed", () => {
    expect(withType(FILLED, "mysql").port).toBe("3306");
    expect(withType({ ...FILLED, port: "6432" }, "mysql").port).toBe("6432");
  });

  it("trims what was typed, but not the password", () => {
    expect(inputFromForm(FILLED)).toMatchObject({ host: "db.local", port: 5432, password: " p w ", ssl: false });
  });

  it("fills from a saved connection without a password", () => {
    const saved = { id: "1", title: "Shop", type: "mysql", host: "h", port: 3307, database: "d", user: "u", ssl: true, agentAccess: "full", hasPassword: true } as const;
    expect(formFromConnection(saved)).toEqual({ title: "Shop", type: "mysql", host: "h", port: "3307", database: "d", user: "u", password: "", ssl: true, agentAccess: "full", create: false });
  });

  it("a SQLite connection is a file, which agents may write to unless the person says no", () => {
    const form = withFile(withType({ ...FILLED, title: "" }, "sqlite"), "/Users/me/my expenses.sqlite3");
    expect(validateDatabaseForm(form)).toBeNull();
    expect(inputFromForm(form)).toMatchObject({ title: "my expenses", database: "/Users/me/my expenses.sqlite3", host: "", user: "", password: "", agentAccess: "full" });
    expect(withType(form, "postgres")).toMatchObject({ database: "", port: "5432", agentAccess: "read" });
    expect(validateDatabaseForm(withType(FILLED, "sqlite"))).toMatch(/file/);
  });

  it("says what is missing", () => {
    expect(validateDatabaseForm(FILLED)).toBeNull();
    expect(validateDatabaseForm({ ...FILLED, host: " " })).toMatch(/host/);
    expect(validateDatabaseForm({ ...FILLED, port: "54x" })).toMatch(/port/);
  });
});
