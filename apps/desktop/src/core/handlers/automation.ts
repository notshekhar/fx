/** Settings → Scheduled tasks and the Workflows page (automation/). */
import type { Automation } from "../../automation/index.js";
import { optionalString, requireString, type HandlerTable } from "./table.js";

export function automationHandlers(automation: Automation): HandlerTable {
  const { tasks, workflows, engine } = automation;
  return {
    "scheduledTasks.list": () => ({
      tasks: tasks.list(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      webhooks: automation.webhookListener(),
    }),
    "scheduledTasks.upsert": (params) => tasks.upsert(params),
    "scheduledTasks.setEnabled": (params) => tasks.setEnabled(requireString(params, "id"), params["enabled"] !== false),
    "scheduledTasks.delete": (params) => {
      tasks.delete(requireString(params, "id"));
      return { ok: true };
    },
    "scheduledTasks.runNow": (params) => tasks.runNow(requireString(params, "id")),
    "scheduledTasks.runs": (params) => tasks.runs(requireString(params, "id")),
    "scheduledTasks.deliveries": (params) => tasks.deliveries(requireString(params, "id")),
    "scheduledTasks.rotateWebhookToken": (params) => tasks.rotateWebhookToken(requireString(params, "id")),
    "automation.webhooks.set": (params) =>
      automation.setWebhookSettings({
        ...(typeof params["enabled"] === "boolean" ? { enabled: params["enabled"] } : {}),
        ...(typeof params["port"] === "number" ? { port: params["port"] } : {}),
      }),

    "workflows.list": () => ({ workflows: workflows.list(), runs: workflows.runs() }),
    "workflows.save": (params) => workflows.save(params["definition"], optionalString(params, "id")),
    "workflows.delete": (params) => {
      workflows.delete(requireString(params, "id"));
      return { ok: true };
    },
    "workflows.start": (params) => engine.start(requireString(params, "id"), params["payload"] ?? null, "manual"),
    "workflows.run": (params) => workflows.run(requireString(params, "runId")),
    "workflows.answer": (params) => engine.answer(requireString(params, "runId"), requireString(params, "choice"), optionalString(params, "reason")),
    "workflows.resume": (params) => engine.resume(requireString(params, "runId")),
    "workflows.cancel": (params) => engine.cancel(requireString(params, "runId"), optionalString(params, "reason")),
  };
}
