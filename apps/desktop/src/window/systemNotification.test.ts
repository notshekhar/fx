import { describe, expect, mock, test } from "bun:test";

void mock.module("electron", () => ({ Notification: { isSupported: () => false } }));

const { addonNotification } = await import("./systemNotification");

/** native/notify.mm as a fake: what it was asked to show, and a way to click. */
function fakeAddon() {
  const shown: { id: string; title: string; body: string }[] = [];
  const closed: string[] = [];
  let click: (id: string) => void = () => undefined;
  const addon = {
    start: (onClick: (id: string) => void) => {
      click = onClick;
    },
    show: (id: string, title: string, body: string) => shown.push({ id, title, body }),
    close: (id: string) => closed.push(id),
  };
  return { addon, shown, closed, click: (id: string) => click(id) };
}

describe("notifications on macOS, through oren's own addon", () => {
  test("each one goes to macOS with its title and body", () => {
    const fake = fakeAddon();
    const show = addonNotification(fake.addon);
    show({ title: "Claude finished", body: "fix the login bug", onClick: () => undefined });
    expect(fake.shown).toEqual([{ id: "oren-1", title: "Claude finished", body: "fix the login bug" }]);
  });

  test("clicking one opens its own thread, once", () => {
    const fake = fakeAddon();
    const show = addonNotification(fake.addon);
    const opened: string[] = [];
    show({ title: "a", body: "", onClick: () => opened.push("thread a") });
    show({ title: "b", body: "", onClick: () => opened.push("thread b") });
    fake.click("oren-2");
    fake.click("oren-2");
    expect(opened).toEqual(["thread b"]);
  });

  test("a settled prompt takes its notification away, and a later click does nothing", () => {
    const fake = fakeAddon();
    const opened: string[] = [];
    const shown = addonNotification(fake.addon)({ title: "a", body: "", onClick: () => opened.push("a") });
    shown?.close();
    fake.click("oren-1");
    expect(fake.closed).toEqual(["oren-1"]);
    expect(opened).toEqual([]);
  });
});
