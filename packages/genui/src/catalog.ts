/**
 * The inline UI's catalog: json-render's standard components, with oren's own
 * wording for the parts of the schema that assumed a terminal app.
 *
 * Only `@json-render/tui/server` is imported, never the package root: the root
 * also exports json-render's terminal renderer, which pulls in Vercel's `tui`
 * package (it needs Node 24). oren draws the spec with React, so it only needs
 * the definitions.
 */
import { defineCatalog } from "@json-render/core";
import { schema, standardComponentDefinitions } from "@json-render/tui/server";
import { UI_SUBMIT_ACTION } from "./submission";

/** The submit action as oren runs it: a terminal's "exit" becomes a message to the agent. */
const SUBMIT_DESCRIPTION =
    "Submit the UI: its values reach you as the person's next message. Params: { result?: any } — " +
    'e.g. { "result": { "$state": "/form" } }.';

/** The schema's own rules, rewritten for a chat: nothing floats over it, and nothing exits. */
const OREN_RULES = [
    "Keep element trees intact: every child key must exist, and every element includes children (use [] for leaves).",
    "Put visible, on, repeat, and watch on the element object, not inside props.",
    "Use Stack for layout, borders, padding, and gap; render content in children.",
    "Use semantic tones for emphasis: primary, success, destructive, muted, code, heading, link.",
    "Use Table for tabular data and Button for actions. A Dialog draws in place, inside the reply, not as a modal.",
    `Bind "${UI_SUBMIT_ACTION}" to a Button only when you need the person's input back; it sends you their values.`,
];

/** json-render's terminal schema with oren's rules and submit wording; the spec shape is unchanged. */
const orenSchema: typeof schema = {
    ...schema,
    defaultRules: OREN_RULES,
    builtInActions: (schema.builtInActions ?? []).map((action) =>
        action.name === UI_SUBMIT_ACTION ? { ...action, description: SUBMIT_DESCRIPTION } : action,
    ),
};

export const uiCatalog = defineCatalog(orenSchema, { components: standardComponentDefinitions, actions: {} });
