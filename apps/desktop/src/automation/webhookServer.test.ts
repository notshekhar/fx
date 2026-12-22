/**
 * Webhooks over real HTTP: oren's listener on an explicit high port on
 * 127.0.0.1, a signed request running a task, and every way one is refused.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { harness, replyScript } from "../core/testing.js";
import type { OrenCore } from "../core/index.js";
import type { DeliveryRow } from "../store/index.js";
import type { WebhookListener } from "./index.js";
import type { TaskView } from "./scheduledTasks.js";
import { FakeClock, settle } from "./testing.js";
import type { WorkflowRunRow } from "../store/index.js";
import type { WorkflowView } from "./workflows/service.js";

const PORT = 47732;
const SECRET = "hook-secret";

async function listen(core: OrenCore): Promise<WebhookListener> {
  return (await core.call("automation.webhooks.set", { enabled: true, port: PORT })) as WebhookListener;
}

function post(url: string, body: string, headers: Record<string, string> = {}) {
  return fetch(url, { method: "POST", body, headers: { "content-type": "application/json", ...headers } });
}

/**
 * Each test's core, stopped after it even when it fails, so the port is free
 * for the next. Its database lives in a folder of this file's, removed only
 * once the core has stopped.
 */
const opened: { core: OrenCore; dir: string }[] = [];
afterEach(async () => {
  for (const { core, dir } of opened.splice(0)) {
    await core.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

async function listeningCore(): Promise<OrenCore> {
  const dir = mkdtempSync(join(tmpdir(), "oren-webhooks-"));
  const { core } = harness(replyScript, join(dir, "oren.db"), { clock: new FakeClock(Date.now()) });
  opened.push({ core, dir });
  await core.startAutomation();
  return core;
}

const sign = (body: string) => `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`;

describe("webhooks", () => {
  test("off until switched on, then on 127.0.0.1 at the port set", async () => {
    const core = await listeningCore();
    const list = (await core.call("scheduledTasks.list", {})) as { webhooks: WebhookListener };
    expect(list.webhooks).toMatchObject({ enabled: false, running: false, port: 47731, host: "127.0.0.1" });
    await expect(fetch(`http://127.0.0.1:${PORT}/`)).rejects.toThrow();

    expect(await listen(core)).toMatchObject({ enabled: true, running: true, port: PORT });
    expect((await fetch(`http://127.0.0.1:${PORT}/hooks/tasks/nope/nope`, { method: "POST" })).status).toBe(404);
    await core.call("automation.webhooks.set", { enabled: false });
    await expect(fetch(`http://127.0.0.1:${PORT}/`)).rejects.toThrow();
  });

  test("a signed request runs the task with its prompt filled in; a bad signature, a filtered event or a paused task doesn't", async () => {
    const core = await listeningCore();
    await listen(core);
    const task = (await core.call("scheduledTasks.upsert", {
      title: "PR review",
      prompt: "Review PR {{body.number}}",
      cwd: "/tmp/oren-webhook-test",
      model: "claude-code/default",
      schedule: {
        type: "webhook",
        signature: { header: "X-Hub-Signature-256", encoding: "hex", prefix: "sha256=" },
        filters: [{ path: "body.action", op: "equals", value: "opened" }],
      },
      webhookSecret: SECRET,
    })) as TaskView;
    expect(task.webhook?.hasSecret).toBe(true);
    const url = task.webhook!.url!;
    expect(url).toStartWith(`http://127.0.0.1:${PORT}/hooks/tasks/`);

    const opened = JSON.stringify({ action: "opened", number: 7 });
    const accepted = await post(url, opened, { "x-hub-signature-256": sign(opened) });
    expect(accepted.status).toBe(202);
    await settle();

    expect((await post(url, opened, { "x-hub-signature-256": "sha256=00" })).status).toBe(401);
    const closed = JSON.stringify({ action: "closed", number: 8 });
    expect((await post(url, closed, { "x-hub-signature-256": sign(closed) })).status).toBe(202);
    expect((await post(`${url}x`, opened, { "x-hub-signature-256": sign(opened) })).status).toBe(404);
    expect((await post(url, "x".repeat(1024 * 1024 + 1))).status).toBe(413);
    await core.call("scheduledTasks.setEnabled", { id: task.id, enabled: false });
    expect((await post(url, opened, { "x-hub-signature-256": sign(opened) })).status).toBe(409);

    const deliveries = (await core.call("scheduledTasks.deliveries", { id: task.id })) as DeliveryRow[];
    expect(deliveries.map((delivery) => delivery.outcome)).toEqual(["disabled", "filtered", "rejected_signature", "accepted"]);
    expect(deliveries[3]!.renderedPrompt).toContain("Review PR <webhook-data-");
    expect(deliveries[3]!.headers["x-hub-signature-256"]).toBe("[redacted]");
    const [thread] = (await core.call("session.list", {})) as { firstUserMessage: string }[];
    expect(thread!.firstUserMessage).toContain(">7</webhook-data-");

    // Rotating the token retires the old URL.
    const rotated = (await core.call("scheduledTasks.rotateWebhookToken", { id: task.id })) as TaskView;
    expect(rotated.webhook!.url).not.toBe(url);
    expect((await post(url, opened)).status).toBe(404);
  });

  test("a workflow's webhook starts a run with the JSON body as its payload", async () => {
    const core = await listeningCore();
    await listen(core);
    const workflow = (await core.call("workflows.save", {
      definition: { name: "ship", title: "Ship {{payload.name}}", stages: [{ id: "ok", type: "approval", title: "Ship?", choices: ["Ship"] }] },
    })) as WorkflowView;
    const response = await post(workflow.webhook.url!, JSON.stringify({ name: "v2" }));
    expect(response.status).toBe(202);
    const { runId } = (await response.json()) as { runId: string };
    expect(await core.call("workflows.run", { runId })).toMatchObject({
      title: "Ship v2",
      trigger: "webhook",
      status: "waiting",
    } satisfies Partial<WorkflowRunRow>);
    expect((await post(workflow.webhook.url!, "not json")).status).toBe(400);
  });
});
