/** One tool for everything in the project's API collections, as the API panel has them. */
import type { Apis } from "../../apis/index.js";
import { textResult, type OrenTool } from "../protocol.js";
import { API_ACTIONS } from "./apiActions.js";
import { DRAFT_PROPERTIES, requireOneOf } from "./apiDraft.js";

const DESCRIPTION = `Lists, reads, adds, changes and deletes the project's API collections, folders, requests, environments and variables, which the person sees and sends from oren's API panel. It doesn't send requests.

- list: every collection with its folders, requests, environments and variables. Start here before changing or deleting.
- get_request, add_request, update_request, delete_request: \`request\` is its name, folder/name or file. An update changes only what is given; \`name\` renames.
- add_folder, update_folder, delete_folder: \`folder\` may be a path like Users/Admin. Headers, auth, scripts and variables on a folder or collection go to every request in it.
- add_collection, update_collection, delete_collection: \`collection\` is its name. Adding a request makes the collection and folder it names, so add_collection is seldom needed.
- set_variables: \`variables\` by name, null to remove one; into \`environment\` (made if missing), \`folder\` or \`request\`, else the collection itself. delete_environment and use_environment take \`environment\`.

Give a request {{variables}} for hosts and tokens. Never write a real password or token into one: make it a variable with \`secret: true\` in an environment and let the person fill it in. Put what differs between local and production, a base URL above all, in an environment such as \`local\`: that is where the person looks for it and switches it. The collection's own variables are for what never changes. Deleted files go to the trash. Delete only what the person asked to delete.`;

const INPUT_SCHEMA = {
  type: "object",
  properties: {
    action: { type: "string", enum: Object.keys(API_ACTIONS) },
    collection: { type: "string", description: "Its name or folder on disk; the only one, or a first one, when absent." },
    folder: { type: "string", description: "A folder in the collection, e.g. Users or Users/Admin." },
    request: { type: "string", description: "Which request to read, change or delete." },
    environment: { type: "string" },
    name: { type: "string", description: "What to call the new request, or the new name in an update." },
    variables: { type: "object", description: "Values by name; null removes one.", additionalProperties: { type: ["string", "null"] } },
    secret: { type: "boolean", description: "set_variables in an environment: oren keeps the values out of the file and out of these answers." },
    ...DRAFT_PROPERTIES,
  },
  required: ["action"],
};

/** Runs works one after another: agents call in parallel, and two adds would both make the folder they share. */
function inTurn() {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(work: () => Promise<T>): Promise<T> => {
    const next = last.then(work, work);
    last = next.catch(() => {});
    return next;
  };
}

export function apiTools(apis: Apis, projectOf: (sessionId: string) => string | null): OrenTool[] {
  const queue = inTurn();
  return [
    {
      name: "api_collections",
      description: DESCRIPTION,
      inputSchema: INPUT_SCHEMA,
      run: (args, { sessionId }) =>
        queue(async () => {
          const action = requireOneOf(args, "action", Object.keys(API_ACTIONS));
          if (action === undefined) throw new Error("action is required");
          const project = projectOf(sessionId);
          if (project === null) throw new Error("This thread isn't in a project, and API collections belong to one.");
          const result = await API_ACTIONS[action]!({ apis, project, args });
          return textResult(JSON.stringify({ action, project, ...result }, null, 2));
        }),
    },
  ];
}
