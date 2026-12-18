/** fx's subthread tools: hand work to another agent in a child thread. */
import { optionalString, requireString } from "../../core/handlers/table.js";
import type { Subthreads, SubthreadView } from "../../core/subthreads.js";
import { subthreadOptions } from "../../core/subthreadChoices.js";
import { listableThreads, threadConversation, threadListing } from "../../core/threadListing.js";
import type { Store } from "../../store/index.js";
import { textResult, type FxTool } from "../protocol.js";
import { listPage, listQueryOf, listQuerySchema } from "./listQuery.js";

export interface ThreadToolDeps {
  readonly subthreads: Subthreads;
  readonly store: Store;
  readonly running: (sessionId: string) => boolean;
}

function describe(view: SubthreadView): string {
  return JSON.stringify(view, null, 2);
}

const THREAD_ID = { type: "string", description: "The subthread's id, as thread_start or thread_list gave it." };

export function threadTools({ subthreads, store, running }: ThreadToolDeps): FxTool[] {
  return [
    {
      name: "thread_start",
      description:
        "Start a subthread: a child thread where another agent (or another copy of you) works on a task in the same folder. " +
        "Returns at once with its id; you get a message with its reply when it finishes, so don't poll. " +
        "The person sees it under this thread and can open it.",
      inputSchema: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "The full brief: the subthread starts with no other context." },
          title: { type: "string", description: "A short name for the sidebar." },
          model: {
            type: "string",
            description:
              "One of your own agent's models (thread_models lists them), e.g. `opus` or `claude-code/haiku`. Yours when absent; another agent's is refused.",
          },
          effort: { type: "string", description: "How hard it thinks: one of your agent's effort levels (thread_models lists them). Yours when absent." },
        },
        required: ["prompt"],
      },
      run: (args, { sessionId }) => {
        const model = optionalString(args, "model");
        const effort = optionalString(args, "effort");
        const title = optionalString(args, "title");
        const view = subthreads.start(sessionId, {
          prompt: requireString(args, "prompt"),
          ...(model ? { model } : {}),
          ...(effort ? { effort } : {}),
          ...(title ? { title } : {}),
        });
        return textResult(describe(view));
      },
    },
    {
      name: "thread_models",
      description: "The models and effort levels a subthread can run on — your own agent's — and the ones you run on.",
      inputSchema: { type: "object", properties: {} },
      run: (_args, { sessionId }) => {
        const parent = store.sessions.get(sessionId);
        if (!parent) throw new Error(`Unknown sessionId: ${sessionId}`);
        return textResult(JSON.stringify(subthreadOptions(store, parent), null, 2));
      },
    },
    {
      name: "thread_send",
      description: "Send a follow-up to one of your subthreads. You get a message with its reply when it finishes.",
      inputSchema: {
        type: "object",
        properties: { thread_id: THREAD_ID, message: { type: "string" } },
        required: ["thread_id", "message"],
      },
      run: (args, { sessionId }) =>
        textResult(describe(subthreads.send(sessionId, requireString(args, "thread_id"), requireString(args, "message")))),
    },
    {
      name: "thread_read",
      description: "A subthread's status (running or idle) and its latest reply.",
      inputSchema: { type: "object", properties: { thread_id: THREAD_ID }, required: ["thread_id"] },
      run: (args, { sessionId }) => textResult(describe(subthreads.view(sessionId, requireString(args, "thread_id")))),
    },
    {
      name: "thread_list",
      description:
        "Threads: the subthreads this thread started by default (with their latest reply), or every thread in a folder (cwd). " +
        "All filters are optional and combine. Newest first, a page at a time — pass next_cursor back for more.",
      inputSchema: {
        type: "object",
        properties: listQuerySchema({
          cwd: "A folder (absolute path, e.g. your working directory): list every thread in it, not just your subthreads.",
          body: "the conversation",
        }),
      },
      run: (args, { sessionId }) => {
        const query = listQueryOf(args);
        const rows = listableThreads(store, sessionId, query.cwd);
        const page = listPage(rows, query, (row) => ({
          title: row.name ?? row.firstUserMessage ?? "",
          updatedAt: row.updatedAt,
          body: () => threadConversation(store, row.id),
        }));
        const threads = page.items.map(({ item, grep }) => ({
          ...threadListing(item, running),
          // Your own subthreads say what they last replied, as thread_read does.
          ...(item.parentId === sessionId && item.kind === "subthread"
            ? { lastReply: subthreads.view(sessionId, item.id).lastReply }
            : {}),
          ...(grep ? { matches: grep } : {}),
        }));
        return textResult(JSON.stringify({ threads, total: page.total, next_cursor: page.next_cursor }, null, 2));
      },
    },
    {
      name: "thread_message_parent",
      description:
        "Only in a subthread: send a message to the thread that started you — a question you need answered, progress, " +
        "or a partial result. It arrives as that thread's next message, and its agent can answer with thread_send. " +
        "Your final reply reaches it anyway when your turn ends, so don't repeat it here.",
      inputSchema: { type: "object", properties: { message: { type: "string" } }, required: ["message"] },
      run: (args, { sessionId }) => textResult(describe(subthreads.messageParent(sessionId, requireString(args, "message")))),
    },
    {
      name: "thread_stop",
      description: "Stop a subthread's running turn.",
      inputSchema: { type: "object", properties: { thread_id: THREAD_ID }, required: ["thread_id"] },
      run: async (args, { sessionId }) => textResult(describe(await subthreads.stop(sessionId, requireString(args, "thread_id")))),
    },
  ];
}
