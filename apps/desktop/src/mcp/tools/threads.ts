/** fx's thread tools: hand work to a subthread, and read, message or list any thread. */
import { optionalString, requireString } from "../../core/handlers/table.js";
import type { Subthreads, ThreadView } from "../../core/subthreads.js";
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

function describe(view: ThreadView): string {
  return JSON.stringify(view, null, 2);
}

const THREAD_ID = { type: "string", description: "A thread's id, as thread_start or thread_list gave it." };

/** How many of a thread's last messages `thread_read` shows when asked; enough to catch up, not a whole history. */
const MAX_READ_MESSAGES = 200;

function lastOf(args: Record<string, unknown>): number | undefined {
  const last = args["last"];
  if (last === undefined) return undefined;
  if (typeof last !== "number" || !Number.isInteger(last) || last < 1) throw new Error("last must be a whole number of messages, 1 or more");
  return Math.min(last, MAX_READ_MESSAGES);
}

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
      description:
        "Send a message to another thread — one of your subthreads or any other (thread_list finds them). " +
        "It shows there as a message from you and runs as that thread's next turn; you get a message with its reply when it finishes.",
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
      description:
        "Any thread's status (running or idle) and its latest reply — your own when thread_id is left out. " +
        `Pass last to also get its last messages as text (up to ${MAX_READ_MESSAGES}), e.g. to catch up on earlier conversation.`,
      inputSchema: {
        type: "object",
        properties: {
          thread_id: { ...THREAD_ID, description: "A thread's id, as thread_start or thread_list gave it. Yours when absent." },
          last: { type: "number", description: "How many of its last messages to include as text." },
        },
      },
      run: (args, { sessionId }) => textResult(describe(subthreads.read(optionalString(args, "thread_id") ?? sessionId, lastOf(args)))),
    },
    {
      name: "thread_list",
      description:
        "Threads: every thread in your folder by default, or in another folder (cwd), or only the subthreads you started (subthreads: true, with their latest reply). " +
        "All filters are optional and combine. Newest first, a page at a time — pass next_cursor back for more.",
      inputSchema: {
        type: "object",
        properties: {
          ...listQuerySchema({
            cwd: "Another folder (absolute path) to list the threads of. Your own folder when absent.",
            body: "the conversation",
          }),
          subthreads: { type: "boolean", description: "Only the subthreads you started." },
        },
      },
      run: (args, { sessionId }) => {
        const query = listQueryOf(args);
        const rows = listableThreads(store, sessionId, {
          ...(query.cwd ? { cwd: query.cwd } : {}),
          subthreads: args["subthreads"] === true,
        });
        const page = listPage(rows, query, (row) => ({
          title: row.name ?? row.firstUserMessage ?? "",
          updatedAt: row.updatedAt,
          body: () => threadConversation(store, row.id),
        }));
        const threads = page.items.map(({ item, grep }) => ({
          ...threadListing(item, running),
          // Your own subthreads say what they last replied, as thread_read does.
          ...(item.parentId === sessionId && item.kind === "subthread"
            ? { lastReply: subthreads.read(item.id).lastReply }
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
      description: "Stop the running turn of a thread you started or sent work to.",
      inputSchema: { type: "object", properties: { thread_id: THREAD_ID }, required: ["thread_id"] },
      run: async (args, { sessionId }) => textResult(describe(await subthreads.stop(sessionId, requireString(args, "thread_id")))),
    },
  ];
}
