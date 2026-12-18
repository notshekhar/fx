/**
 * The guide `ui_guide` returns: json-render's inline chat format — prose with
 * ```spec fences of JSONL patches — and fx's component catalog, which fx
 * draws as the reply streams. Built in packages/genui, beside the catalog the
 * renderer draws from.
 */
import { uiPrompt } from "@fx/genui";

export function uiGuide(): string {
  return uiPrompt();
}
