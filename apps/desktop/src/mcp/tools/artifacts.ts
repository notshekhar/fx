/** oren's artifact tools: pages, documents, diagrams and code shown beside the thread. */
import { randomUUID } from "node:crypto";

import { optionalString, requireString } from "../../core/handlers/table.js";
import { ARTIFACT_KINDS, type ArtifactKind, type ArtifactRow, type Store } from "../../store/index.js";
import { textResult, type OrenTool } from "../protocol.js";
import { listPage, listQueryOf, listQuerySchema } from "./listQuery.js";

/** Tells the renderer an artifact was made or changed, so an open panel follows it. */
export type ArtifactChanged = (artifact: ArtifactRow) => void;

/** An artifact without its content: what the agent gets back after sending it, and what a list shows. */
function withoutContent(artifact: ArtifactRow): Omit<ArtifactRow, "content"> {
  const { content: _content, ...rest } = artifact;
  return rest;
}

function summary(artifact: ArtifactRow): string {
  return JSON.stringify(withoutContent(artifact), null, 2);
}

function kindOf(value: unknown): ArtifactKind {
  if (typeof value === "string" && (ARTIFACT_KINDS as readonly string[]).includes(value)) return value as ArtifactKind;
  throw new Error(`kind must be one of ${ARTIFACT_KINDS.join(", ")}`);
}

const ARTIFACT_ID = { type: "string", description: "The artifact's id, as artifact_create or artifact_list gave it." };

export function artifactTools(store: Store, changed: ArtifactChanged): OrenTool[] {
  /** The folder a thread works in: its artifacts are that folder's. */
  const folderOf = (sessionId: string): string => {
    const session = store.sessions.get(sessionId);
    if (!session) throw new Error(`Unknown sessionId: ${sessionId}`);
    return session.cwd;
  };
  /** An artifact of the caller's folder; agents don't reach into other folders. */
  const inFolder = (sessionId: string, id: string): ArtifactRow => {
    const artifact = store.artifacts.get(id);
    if (!artifact || artifact.cwd !== folderOf(sessionId)) throw new Error(`no artifact ${id} in this folder`);
    return artifact;
  };
  return [
    {
      name: "artifact_create",
      description:
        "Make an artifact: a standalone piece of work the person opens in oren's side panel — a web page (html, sandboxed, " +
        "no network), a document (markdown), an svg, a mermaid diagram, or code. Use it for things worth keeping or " +
        "iterating on; for quick visuals inside your reply, write a ```spec UI block instead (see ui_guide).",
      inputSchema: {
        type: "object",
        properties: {
          title: { type: "string" },
          kind: { type: "string", enum: [...ARTIFACT_KINDS] },
          content: { type: "string", description: "The whole artifact: a complete html document, markdown, svg, mermaid or code." },
          language: { type: "string", description: "For kind code: the language, e.g. typescript." },
        },
        required: ["title", "kind", "content"],
      },
      run: (args, { sessionId }) => {
        const language = optionalString(args, "language");
        const artifact = store.artifacts.create({
          id: randomUUID(),
          sessionId,
          cwd: folderOf(sessionId),
          title: requireString(args, "title"),
          kind: kindOf(args["kind"]),
          content: requireString(args, "content"),
          ...(language ? { language } : {}),
        });
        changed(artifact);
        return textResult(summary(artifact));
      },
    },
    {
      name: "artifact_update",
      description: "Replace the content (and title, if given) of any artifact of the folder you work in. The panel shows the new version at once.",
      inputSchema: {
        type: "object",
        properties: { id: ARTIFACT_ID, content: { type: "string" }, title: { type: "string" } },
        required: ["id", "content"],
      },
      run: (args, { sessionId }) => {
        const id = requireString(args, "id");
        inFolder(sessionId, id);
        const title = optionalString(args, "title");
        const artifact = store.artifacts.update(id, { content: requireString(args, "content"), ...(title ? { title } : {}) });
        changed(artifact);
        return textResult(summary(artifact));
      },
    },
    {
      name: "artifact_list",
      description:
        "Artifacts, without their content: those of the folder you work in by default — whichever thread made them — or of " +
        "another folder (cwd). All filters are optional and combine. Newest first, a page at a time — pass next_cursor back for more.",
      inputSchema: {
        type: "object",
        properties: {
          ...listQuerySchema({
            cwd: "Another folder (absolute path) to list the artifacts of, instead of your own.",
            body: "the content",
          }),
          this_thread: { type: "boolean", description: "Only the artifacts this thread made." },
        },
      },
      run: (args, { sessionId }) => {
        const query = listQueryOf(args);
        const artifacts =
          args["this_thread"] === true ? store.artifacts.list(sessionId) : store.artifacts.inFolder(query.cwd ?? folderOf(sessionId));
        const page = listPage(artifacts, query, (artifact) => ({
          title: artifact.title,
          updatedAt: artifact.updatedAt,
          body: () => artifact.content,
        }));
        const items = page.items.map(({ item, grep }) => ({ ...withoutContent(item), ...(grep ? { matches: grep } : {}) }));
        return textResult(JSON.stringify({ artifacts: items, total: page.total, next_cursor: page.next_cursor }, null, 2));
      },
    },
    {
      name: "artifact_read",
      description: "An artifact's current content — any artifact of the folder you work in.",
      inputSchema: { type: "object", properties: { id: ARTIFACT_ID }, required: ["id"] },
      run: (args, { sessionId }) => textResult(inFolder(sessionId, requireString(args, "id")).content),
    },
  ];
}
