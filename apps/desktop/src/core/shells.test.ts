/**
 * Background shells from each agent's own updates, in the shapes recorded
 * from the real adapters on 2026-12-21 (claude-agent-acp 0.118.1, opencode
 * 2.6.5, Grok Build 1.0.117): a shell goes blue when it starts, grey when it ends, and a second
 * one goes blue again.
 */
import { describe, expect, test } from "bun:test";

import type { PromptResponse, SessionUpdate } from "@agentclientprotocol/sdk";

import { ShellTracker } from "./shells.js";
import { harness, newThread, update, waitFor, type Script } from "./testing.js";

const up = (value: unknown) => value as SessionUpdate;
const running = (tracker: ShellTracker) => tracker.list().map((shell) => [shell.id, shell.running]);

function claudeShell(tracker: ShellTracker, id: string, command: string): void {
  const bash = { claudeCode: { toolName: "Bash" } };
  tracker.observe(up({ sessionUpdate: "tool_call", toolCallId: id, status: "pending", _meta: { ...bash, terminal_info: { terminal_id: id } } }));
  tracker.observe(up({ sessionUpdate: "tool_call_update", toolCallId: id, rawInput: { command, run_in_background: true }, _meta: bash }));
  tracker.observe(
    up({ sessionUpdate: "tool_call_update", toolCallId: id, _meta: { claudeCode: { toolName: "Bash", toolResponse: { backgroundTaskId: `task-${id}` } } } }),
  );
  tracker.observe(up({ sessionUpdate: "tool_call_update", toolCallId: id, status: "completed", _meta: bash }));
}

const claudeExit = (id: string) =>
  up({ sessionUpdate: "tool_call_update", toolCallId: id, _meta: { terminal_exit: { terminal_id: id, exit_code: null, signal: null } } });

function opencodeShell(tracker: ShellTracker, id: string, command: string, pid: number): void {
  tracker.observe(up({ sessionUpdate: "tool_call", toolCallId: id, kind: "execute", status: "pending", rawInput: { cwd: "/w" } }));
  tracker.observe(
    up({ sessionUpdate: "tool_call_update", toolCallId: id, kind: "execute", status: "in_progress", rawInput: { command, background: true, cwd: "/w" } }),
  );
  const text = `Command moved to the background (shell ID: sh_${id}).\nPID: ${pid}\nOutput is streaming to: /oc/shell/sh_${id}.out`;
  tracker.observe(
    up({ sessionUpdate: "tool_call_update", toolCallId: id, status: "completed", content: [{ type: "content", content: { type: "text", text } }] }),
  );
}

describe("Claude's background shells", () => {
  test("each new shell runs after an earlier one finished", () => {
    const tracker = new ShellTracker();
    claudeShell(tracker, "a", "sleep 4");
    tracker.observe(claudeExit("a"));
    claudeShell(tracker, "b", "sleep 12");
    expect(running(tracker)).toEqual([["a", false], ["b", true]]);
    expect(tracker.get("b")?.command).toBe("sleep 12");
    tracker.observe(claudeExit("b"));
    expect(running(tracker)).toEqual([["a", false], ["b", false]]);
  });

  test("a foreground command is not a shell", () => {
    const tracker = new ShellTracker();
    tracker.observe(up({ sessionUpdate: "tool_call_update", toolCallId: "f", rawInput: { command: "ls" }, _meta: { claudeCode: { toolName: "Bash" } } }));
    tracker.observe(up({ sessionUpdate: "tool_call_update", toolCallId: "f", status: "completed", _meta: { claudeCode: { toolName: "Bash" } } }));
    expect(tracker.list()).toEqual([]);
  });
});

describe("opencode's background shells", () => {
  test("start from the result's PID and output file, and end when that process is gone", async () => {
    const alive = new Set([101]);
    let changes = 0;
    const tracker = new ShellTracker({ isAlive: (pid) => alive.has(pid), pollMs: 5, onChange: () => void (changes += 1) });
    opencodeShell(tracker, "a", "for i in 1 2 3; do echo x; sleep 4; done", 101);
    expect(tracker.get("a")).toMatchObject({ running: true, pid: 101, outputPath: "/oc/shell/sh_a.out", command: "for i in 1 2 3; do echo x; sleep 4; done" });

    alive.delete(101);
    await waitFor(() => tracker.get("a")?.running === false);
    expect(changes).toBe(1);

    alive.add(102);
    opencodeShell(tracker, "b", "sleep 60", 102);
    expect(running(tracker)).toEqual([["a", false], ["b", true]]);
    tracker.dispose();
  });

  test("a command run in the foreground is not a shell", () => {
    const tracker = new ShellTracker({ isAlive: () => true });
    tracker.observe(up({ sessionUpdate: "tool_call_update", toolCallId: "f", kind: "execute", status: "in_progress", rawInput: { command: "ls" } }));
    tracker.observe(
      up({ sessionUpdate: "tool_call_update", toolCallId: "f", status: "completed", content: [{ type: "content", content: { type: "text", text: "PID: 5" } }] }),
    );
    expect(tracker.list()).toEqual([]);
  });
});

function grokShell(tracker: ShellTracker, id: string, taskId: string, command: string): void {
  tracker.observe(up({ sessionUpdate: "tool_call", toolCallId: id, title: "run_terminal_command", rawInput: { command, block_until_ms: 0 } }));
  tracker.observe(up({ sessionUpdate: "tool_call_update", toolCallId: id, rawOutput: { type: "Bash", output: [], exit_code: 0, command } }));
  tracker.observe(
    up({
      sessionUpdate: "tool_call_update",
      toolCallId: id,
      status: "completed",
      rawOutput: { type: "BackgroundTaskStarted", task_id: taskId, task_type: "bash", output_file: `/grok/${id}.log`, status: "running", command },
    }),
  );
}

describe("Grok's background tasks", () => {
  test("start from the BackgroundTaskStarted result and end on Grok's task_completed", () => {
    const tracker = new ShellTracker();
    grokShell(tracker, "a", "task-a", "sleep 4");
    expect(tracker.get("a")).toMatchObject({ running: true, outputPath: "/grok/a.log", command: "sleep 4" });

    expect(tracker.observeAgentUpdate({ sessionUpdate: "task_completed", task_snapshot: { task_id: "task-a", exit_code: 3 } })).toBe(true);
    expect(tracker.get("a")).toMatchObject({ running: false, exitCode: 3 });

    grokShell(tracker, "b", "task-b", "sleep 12");
    expect(running(tracker)).toEqual([["a", false], ["b", true]]);
  });

  test("a background_tasks list that marks a task done ends it too", () => {
    const tracker = new ShellTracker();
    grokShell(tracker, "a", "task-a", "sleep 4");
    tracker.observeAgentUpdate({ sessionUpdate: "background_tasks", tasks: [{ task_id: "task-a", status: "running" }] });
    expect(tracker.get("a")?.running).toBe(true);
    tracker.observeAgentUpdate({ sessionUpdate: "background_tasks", tasks: [{ task_id: "task-a", status: "completed", exit_code: 0 }] });
    expect(tracker.get("a")).toMatchObject({ running: false, exitCode: 0 });
  });
});

describe("through oren core", () => {
  test("a Grok task's end, sent on Grok's own method after the turn, reaches the thread's shells", async () => {
    let finish: (() => void) | undefined;
    const script: Script = async (events, acp) => {
      update(acp, events, {
        sessionUpdate: "tool_call_update",
        toolCallId: "g1",
        status: "completed",
        rawOutput: { type: "BackgroundTaskStarted", task_id: "t1", output_file: "/grok/g1.log", command: "sleep 4" },
      });
      finish = () => events.agentUpdate?.(acp, { sessionUpdate: "task_completed", task_snapshot: { task_id: "t1", exit_code: 0 } });
      return { stopReason: "end_turn" } as PromptResponse;
    };
    const { core, ended } = harness(script);
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "run it in the background" });
    await done;
    const shells = async () => (await core.call("session.shells", { sessionId: id })) as { id: string; running: boolean }[];
    expect(await shells()).toMatchObject([{ id: "g1", running: true }]);

    finish!();
    expect(await shells()).toMatchObject([{ id: "g1", running: false }]);
    await core.stop();
  });
});
