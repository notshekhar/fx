/**
 * The guide `ui_guide` returns: json-render's inline chat format — prose with
 * ```spec fences of JSONL patches — and oren's component catalog, which oren
 * draws as the reply streams. Built in packages/genui, beside the catalog the
 * renderer draws from.
 */
import { uiPrompt } from "@oren/genui";

export function uiGuide(): string {
  return uiPrompt();
}
