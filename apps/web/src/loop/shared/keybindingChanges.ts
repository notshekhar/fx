/**
 * The person's shortcuts as changes to oren's defaults: the default rules they
 * took away and the rules they added. Kept that way, rather than as a whole
 * list, so a shortcut oren adds later reaches people who changed another one.
 */
import {
  KeybindingRule,
  type KeybindingRule as Rule,
  type ResolvedKeybindingsConfig,
  type ServerRemoveKeybindingInput,
  type ServerUpsertKeybindingInput,
} from "@loop/contracts";
import * as Schema from "effect/Schema";

import { compileResolvedKeybindingRule, compileResolvedKeybindingsConfig, DEFAULT_KEYBINDINGS } from "./keybindings.ts";

const AddedRule = Schema.Struct({
  ...KeybindingRule.fields,
  /** The default it took the place of, which "Reset to default" brings back. */
  replaces: Schema.optional(KeybindingRule),
});
type AddedRule = typeof AddedRule.Type;

export interface KeybindingChanges {
  readonly removed: readonly Rule[];
  readonly added: readonly AddedRule[];
}

export const NO_KEYBINDING_CHANGES: KeybindingChanges = { removed: [], added: [] };

const isRule = Schema.is(KeybindingRule);
const isAddedRule = Schema.is(AddedRule);

/** Saved changes, without any rule this oren can't read (a command a newer one added). */
export function readKeybindingChanges(saved: unknown): KeybindingChanges {
  if (!saved || typeof saved !== "object") return NO_KEYBINDING_CHANGES;
  const { removed, added } = saved as { removed?: unknown; added?: unknown };
  return {
    removed: Array.isArray(removed) ? removed.filter(isRule) : [],
    added: Array.isArray(added) ? added.filter(isAddedRule) : [],
  };
}

const sameRule = (left: Rule, right: Rule): boolean =>
  left.command === right.command && left.key === right.key && whenOf(left) === whenOf(right);

/** Compared as parsed: the settings page writes "a && b" with its own spacing and brackets. */
const whenOf = (rule: Rule): string => JSON.stringify(compileResolvedKeybindingRule(rule)?.whenAst ?? null);

const defaultLike = (rule: Rule): Rule | undefined => DEFAULT_KEYBINDINGS.find((entry) => sameRule(entry, rule));

/** Every shortcut in force. The person's come last, where they win over a default on the same keys. */
export function resolveKeybindings(changes: KeybindingChanges): ResolvedKeybindingsConfig {
  const kept = DEFAULT_KEYBINDINGS.filter((rule) => !changes.removed.some((gone) => sameRule(gone, rule)));
  return compileResolvedKeybindingsConfig([...kept, ...changes.added]);
}

function without(changes: KeybindingChanges, target: Rule): KeybindingChanges {
  if (changes.added.some((rule) => sameRule(rule, target))) {
    return { ...changes, added: changes.added.filter((rule) => !sameRule(rule, target)) };
  }
  const standard = defaultLike(target);
  if (!standard || changes.removed.some((rule) => sameRule(rule, standard))) return changes;
  return { ...changes, removed: [...changes.removed, standard] };
}

const restore = (changes: KeybindingChanges, standard: Rule): KeybindingChanges => ({
  ...changes,
  removed: changes.removed.filter((rule) => !sameRule(rule, standard)),
});

/** The default `target` stands for: itself, or the one it took the place of. */
function replacedBy(changes: KeybindingChanges, target: Rule): Rule | undefined {
  return changes.added.find((rule) => sameRule(rule, target))?.replaces ?? defaultLike(target);
}

/** Adds a shortcut, or puts it in the place of `replace`. */
export function withKeybinding(changes: KeybindingChanges, input: ServerUpsertKeybindingInput): KeybindingChanges {
  const rule = ruleOf(input);
  if (!compileResolvedKeybindingRule(rule)) throw new Error(`"${input.key}" isn't a shortcut oren can use.`);
  const replaces = input.replace ? replacedBy(changes, input.replace) : undefined;
  const base = input.replace ? without(changes, input.replace) : changes;
  const standard = defaultLike(rule);
  if (standard) {
    // Already in force, so this is a reset of another of the command's shortcuts.
    const inForce = !base.removed.some((gone) => sameRule(gone, standard));
    return restore(base, inForce && replaces ? replaces : standard);
  }
  if (base.added.some((entry) => sameRule(entry, rule))) return base;
  return { ...base, added: [...base.added, { ...rule, ...(replaces ? { replaces } : {}) }] };
}

export function withoutKeybinding(changes: KeybindingChanges, target: ServerRemoveKeybindingInput): KeybindingChanges {
  return without(changes, ruleOf(target));
}

const ruleOf = ({ key, command, when }: Rule): Rule => ({ key, command, ...(when ? { when } : {}) });
