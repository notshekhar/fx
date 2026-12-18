/**
 * What the agent is waiting on you for, the way Delta draws it: a card in the
 * conversation just above the input, "Waiting" in its corner, answered in
 * place. Three kinds (loop/prompts.ts):
 *
 * - permission — the tool call (command, diff, plan…) and every option the
 *   agent offered, by its own name. Claude and Codex both send several
 *   options of one kind, so none are merged or renamed.
 * - form — any ACP form elicitation: Claude's AskUserQuestion, Codex's
 *   request_user_input, an MCP server's form. Drawn from the JSON schema
 *   itself: a choice becomes radios, a multi-choice checkboxes, the rest
 *   inputs; each question's free-text companion (Claude's `<id>_custom`,
 *   Codex's note field) sits right under it; Claude's option previews show
 *   for the focused option. Submit / Decline / Dismiss, as ACP's
 *   accept / decline / cancel.
 * - url — a page to open (a sign-in), finished on the agent's side.
 */
import {
  CheckIcon,
  CircleHelpIcon,
  ExternalLinkIcon,
  FileDiffIcon,
  ShieldQuestionIcon,
  SquareTerminalIcon,
  XIcon,
} from "lucide-react";
import { memo, useMemo, useState, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import {
  type FormPrompt,
  type PermissionOption,
  type PermissionPrompt,
  type Prompt,
  type PromptAnswer,
  respondToPrompt,
  type UrlPrompt,
  usePrompts,
} from "../../loop/prompts";

/** Every prompt the thread's agent is waiting on, oldest first. */
export const PromptCards = memo(function PromptCards({
  sessionId,
  className,
}: {
  readonly sessionId: string | null;
  /** Replaces the timeline's indent, for prompts shown elsewhere (Settings → Agents). */
  readonly className?: string;
}) {
  const prompts = usePrompts(sessionId);
  if (prompts.length === 0) return null;
  return (
    <div className={className ?? "mb-2 flex flex-col gap-2 ps-[35px]"} data-prompt-cards="true">
      {prompts.map((prompt) => (
        <PromptCard key={prompt.id} prompt={prompt} />
      ))}
    </div>
  );
});

function PromptCard({ prompt }: { readonly prompt: Prompt }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const answer = (value: PromptAnswer) => {
    setBusy(true);
    setError(null);
    respondToPrompt(prompt, value).catch((cause: unknown) => {
      setBusy(false);
      setError(cause instanceof Error ? cause.message : "Couldn't send the answer.");
    });
  };
  return (
    <section
      aria-label="The agent is waiting on you"
      className="max-w-3xl text-[13px]"
      data-prompt-kind={prompt.kind}
    >
      {prompt.kind === "permission" ? (
        <PermissionBody prompt={prompt} busy={busy} onAnswer={answer} />
      ) : prompt.kind === "form" ? (
        <FormBody prompt={prompt} busy={busy} onAnswer={answer} />
      ) : (
        <UrlBody prompt={prompt} busy={busy} onAnswer={answer} />
      )}
      {error ? <p className="ml-[22px] pl-3 pt-1 text-[12px] text-destructive">{error}</p> : null}
    </section>
  );
}

/** The row the prompt hangs off, drawn like the timeline's tool and thinking rows. */
function Header({ icon, children }: { readonly icon: ReactNode; readonly children: ReactNode }) {
  return (
    <div className="flex max-w-full items-start gap-2 px-1 py-1">
      <span className="mt-[3px] shrink-0 text-amber-500/90 dark:text-amber-400/90 [&_svg]:size-3.5">{icon}</span>
      <div className="min-w-0 text-foreground/85">
        {children}
        <span className="ml-2 text-[12px] text-muted-foreground/45">waiting</span>
      </div>
    </div>
  );
}

/** Everything under the row, on the thin rule the timeline indents details with. */
function Indent({ children }: { readonly children: ReactNode }) {
  return <div className="ml-[11px] border-border/50 border-l pl-[18px]">{children}</div>;
}

/* ---------------------------------------------------------------- permission */

type Rec = Record<string, unknown>;
const rec = (value: unknown): Rec => (value && typeof value === "object" && !Array.isArray(value) ? (value as Rec) : {});
const str = (value: unknown): string | undefined => (typeof value === "string" && value.trim() ? value : undefined);

interface DiffContent {
  readonly path: string;
  readonly oldText: string | null;
  readonly newText: string;
}

function diffsOf(content: unknown): DiffContent[] {
  if (!Array.isArray(content)) return [];
  return content.flatMap((item) => {
    const record = rec(item);
    if (record["type"] !== "diff" || typeof record["newText"] !== "string") return [];
    return [
      {
        path: String(record["path"] ?? ""),
        oldText: typeof record["oldText"] === "string" ? record["oldText"] : null,
        newText: record["newText"],
      },
    ];
  });
}

/** The changed lines of a diff, with the unchanged run around them trimmed. */
function changedLines(diff: DiffContent): { sign: "+" | "-" | " "; text: string }[] {
  const before = diff.oldText === null ? [] : diff.oldText.split("\n");
  const after = diff.newText.split("\n");
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore--;
    endAfter--;
  }
  const context = (lines: string[]) => lines.map((text) => ({ sign: " " as const, text }));
  return [
    ...context(before.slice(Math.max(0, start - 2), start)),
    ...before.slice(start, endBefore).map((text) => ({ sign: "-" as const, text })),
    ...after.slice(start, endAfter).map((text) => ({ sign: "+" as const, text })),
    ...context(after.slice(endAfter, endAfter + 2)),
  ];
}

function PermissionDetail({ prompt }: { readonly prompt: PermissionPrompt }) {
  const input = rec(prompt.rawInput);
  const command = str(input["command"]) ?? (Array.isArray(input["command"]) ? input["command"].join(" ") : undefined);
  const diffs = diffsOf(prompt.content);
  const plan = str(input["plan"]);
  const box = "max-h-72 overflow-auto rounded-md border border-border/50 bg-muted/25 font-mono text-[11.5px] leading-[1.55]";
  if (command) {
    return <pre className={cn(box, "whitespace-pre-wrap break-all p-2.5")}>$ {command}</pre>;
  }
  if (diffs.length > 0) {
    return (
      <div className="flex flex-col gap-2">
        {diffs.map((diff, index) => (
          <div key={`${diff.path}-${index}`} className={box}>
            <div className="sticky top-0 flex items-center gap-1.5 border-border/50 border-b bg-muted/60 px-2.5 py-1 text-muted-foreground/70">
              <FileDiffIcon aria-hidden className="size-3.5" />
              <span className="truncate">{diff.path}</span>
            </div>
            <div className="py-1">
              {changedLines(diff).map((line, lineIndex) => (
                <div
                  key={lineIndex}
                  className={cn(
                    "whitespace-pre-wrap break-all px-2.5",
                    line.sign === "+" && "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                    line.sign === "-" && "bg-red-500/10 text-red-700 dark:text-red-300",
                  )}
                >
                  {line.sign} {line.text}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (plan) {
    return <div className={cn(box, "whitespace-pre-wrap p-2.5 font-sans text-[13px] leading-relaxed")}>{plan}</div>;
  }
  const path = str(input["file_path"]) ?? str(input["path"]) ?? str(input["url"]);
  if (path) return <pre className={cn(box, "whitespace-pre-wrap break-all p-2.5")}>{path}</pre>;
  if (Object.keys(input).length === 0) return null;
  return <pre className={cn(box, "whitespace-pre-wrap break-all p-2.5")}>{JSON.stringify(input, null, 2)}</pre>;
}

function permissionIcon(prompt: PermissionPrompt) {
  if (prompt.toolKind === "execute") return <SquareTerminalIcon aria-hidden className="size-4" />;
  if (prompt.toolKind === "edit" || prompt.toolKind === "delete" || prompt.toolKind === "move") {
    return <FileDiffIcon aria-hidden className="size-4" />;
  }
  return <ShieldQuestionIcon aria-hidden className="size-4" />;
}

function OptionButton({
  option,
  primary,
  busy,
  onPick,
}: {
  readonly option: PermissionOption;
  readonly primary: boolean;
  readonly busy: boolean;
  readonly onPick: () => void;
}) {
  const allow = option.kind === "allow_once" || option.kind === "allow_always";
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onPick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-left text-[13px] transition-colors hover:bg-accent/40 disabled:opacity-40",
        primary ? "bg-accent/45 text-foreground" : allow ? "text-foreground/80" : "text-muted-foreground/75 hover:text-foreground",
      )}
    >
      {allow ? (
        <CheckIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground/70" />
      ) : (
        <XIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground/60" />
      )}
      {option.name}
    </button>
  );
}

function PermissionBody({
  prompt,
  busy,
  onAnswer,
}: {
  readonly prompt: PermissionPrompt;
  readonly busy: boolean;
  readonly onAnswer: (answer: PromptAnswer) => void;
}) {
  // The agent's own order; the first allow is the one the eye should land on.
  const primaryId = prompt.options.find((option) => option.kind === "allow_once")?.optionId;
  return (
    <>
      <Header icon={permissionIcon(prompt)}>{prompt.title}</Header>
      <Indent>
      <div className="pt-0.5">
        <PermissionDetail prompt={prompt} />
      </div>
      <div className="-ml-2 flex flex-wrap items-center gap-0.5 pt-1.5">
        {prompt.options.map((option) => (
          <OptionButton
            key={option.optionId}
            option={option}
            primary={option.optionId === primaryId}
            busy={busy}
            onPick={() => onAnswer({ optionId: option.optionId })}
          />
        ))}
      </div>
      </Indent>
    </>
  );
}

/* ---------------------------------------------------------------------- form */

interface Choice {
  readonly value: string;
  readonly label: string;
  readonly description?: string;
  readonly preview?: string;
}

interface Field {
  readonly key: string;
  readonly heading?: string;
  readonly question?: string;
  readonly type: "single" | "multi" | "boolean" | "number" | "text";
  readonly choices: readonly Choice[];
  readonly secret: boolean;
  readonly required: boolean;
  /** Free-text companion: Claude's "Other", Codex's note. */
  readonly companion?: { readonly key: string; readonly title: string; readonly placeholder?: string; readonly secret: boolean };
}

/** Claude forwards an option's preview here (claude-agent-acp elicitation.ts). */
const CLAUDE_OPTION_META = "_claude/askUserQuestionOption";

function choicesOf(list: unknown): Choice[] {
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    const record = rec(item);
    const value = record["const"];
    if (typeof value !== "string" && typeof value !== "number") return [];
    const preview = str(rec(rec(record["_meta"])[CLAUDE_OPTION_META])["preview"]);
    const description = str(record["description"]);
    return [
      {
        value: String(value),
        label: str(record["title"]) ?? String(value),
        ...(description ? { description } : {}),
        ...(preview ? { preview } : {}),
      },
    ];
  });
}

function enumChoices(list: unknown): Choice[] {
  return Array.isArray(list) ? list.map((value) => ({ value: String(value), label: String(value) })) : [];
}

/** The schema as questions, each with its free-text companion beside it. */
function fieldsOf(schema: unknown): Field[] {
  const root = rec(schema);
  const properties = rec(root["properties"]);
  const required = new Set(Array.isArray(root["required"]) ? root["required"].map(String) : []);
  const keys = Object.keys(properties);
  const companionOf = new Map<string, string>();
  for (const key of keys) {
    const codex = rec(rec(rec(properties[key])["_meta"])["codex"]);
    const parent =
      typeof codex["questionId"] === "string" && codex["role"] === "user_note"
        ? codex["questionId"]
        : key.endsWith("_custom") && keys.includes(key.slice(0, -"_custom".length))
          ? key.slice(0, -"_custom".length)
          : undefined;
    if (parent && parent !== key) companionOf.set(key, parent);
  }
  const fields: Field[] = [];
  for (const key of keys) {
    if (companionOf.has(key)) continue;
    const property = rec(properties[key]);
    const codex = rec(rec(property["_meta"])["codex"]);
    const items = rec(property["items"]);
    const type: Field["type"] =
      property["type"] === "array"
        ? "multi"
        : property["oneOf"] || property["enum"]
          ? "single"
          : property["type"] === "boolean"
            ? "boolean"
            : property["type"] === "number" || property["type"] === "integer"
              ? "number"
              : "text";
    const choices =
      type === "multi"
        ? [...choicesOf(items["anyOf"] ?? items["oneOf"]), ...enumChoices(items["enum"])]
        : [...choicesOf(property["oneOf"]), ...enumChoices(property["enum"])];
    // Claude: title = the short header, description = the question. Codex
    // puts them the other way round.
    const isCodex = Object.keys(codex).length > 0;
    const title = str(property["title"]);
    const description = str(property["description"]);
    const companionKey = [...companionOf].find(([, parent]) => parent === key)?.[0];
    const companion = companionKey ? rec(properties[companionKey]) : undefined;
    const heading = isCodex ? description : title;
    const question = isCodex ? title : description;
    fields.push({
      key,
      ...(heading ? { heading } : {}),
      ...(question ? { question } : {}),
      type,
      choices,
      secret: codex["isSecret"] === true,
      required: required.has(key),
      ...(companionKey && companion
        ? {
            companion: {
              key: companionKey,
              title: str(companion["title"]) ?? "Other",
              ...(str(companion["description"]) ? { placeholder: str(companion["description"])! } : {}),
              secret: rec(rec(companion["_meta"])["codex"])["isSecret"] === true,
            },
          }
        : {}),
    });
  }
  return fields;
}

type Values = Record<string, unknown>;

function isAnswered(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "string") return value.trim() !== "";
  return value !== undefined && value !== null;
}

function ChoiceRow({
  choice,
  multi,
  checked,
  busy,
  onToggle,
  onFocus,
}: {
  readonly choice: Choice;
  readonly multi: boolean;
  readonly checked: boolean;
  readonly busy: boolean;
  readonly onToggle: () => void;
  readonly onFocus: () => void;
}) {
  return (
    <button
      type="button"
      role={multi ? "checkbox" : "radio"}
      aria-checked={checked}
      disabled={busy}
      onClick={onToggle}
      onFocus={onFocus}
      onMouseEnter={onFocus}
      className={cn(
        "-ml-1.5 flex w-[calc(100%+0.375rem)] items-start gap-2 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-accent/25 disabled:opacity-60",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "mt-[3px] flex size-3.5 shrink-0 items-center justify-center border",
          multi ? "rounded-[3px]" : "rounded-full",
          checked ? "border-foreground/80 bg-foreground/85 text-background" : "border-muted-foreground/45",
        )}
      >
        {checked ? multi ? <CheckIcon className="size-2.5" strokeWidth={3} /> : <span className="size-1.5 rounded-full bg-background" /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block", checked ? "text-foreground" : "text-foreground/80")}>{choice.label}</span>
        {choice.description ? (
          <span className="block text-[12px] text-muted-foreground/65 leading-snug">{choice.description}</span>
        ) : null}
      </span>
    </button>
  );
}

const inputClass =
  "w-full border-0 border-border/50 border-b bg-transparent px-0 py-1 text-[13px] outline-none placeholder:text-muted-foreground/45 focus:border-foreground/30";

function FieldView({
  field,
  values,
  busy,
  onChange,
}: {
  readonly field: Field;
  readonly values: Values;
  readonly busy: boolean;
  readonly onChange: (key: string, value: unknown) => void;
}) {
  const value = values[field.key];
  const [focused, setFocused] = useState<string | null>(null);
  const selected = Array.isArray(value) ? value.map(String) : typeof value === "string" ? [value] : [];
  const preview = field.choices.find((choice) => choice.value === (focused ?? selected[0]))?.preview;
  return (
    <div className="flex flex-col gap-1.5">
      {field.heading ? (
        <div className="text-[11px] text-muted-foreground/55 uppercase tracking-wide">{field.heading}</div>
      ) : null}
      {field.question ? (
        <div className="text-foreground/90">
          {field.question}
          {field.required ? <span className="text-muted-foreground"> *</span> : null}
        </div>
      ) : null}
      {field.type === "single" || field.type === "multi" ? (
        <div className="flex flex-col gap-1" role={field.type === "multi" ? "group" : "radiogroup"}>
          {field.choices.map((choice) => (
            <ChoiceRow
              key={choice.value}
              choice={choice}
              multi={field.type === "multi"}
              checked={selected.includes(choice.value)}
              busy={busy}
              onFocus={() => setFocused(choice.value)}
              onToggle={() => {
                if (field.type === "multi") {
                  // From the latest state, not this render's: two quick ticks both count.
                  onChange(field.key, (previous: unknown) => {
                    const current = Array.isArray(previous) ? previous.map(String) : [];
                    return current.includes(choice.value)
                      ? current.filter((item) => item !== choice.value)
                      : [...current, choice.value];
                  });
                } else {
                  onChange(field.key, selected[0] === choice.value ? undefined : choice.value);
                }
              }}
            />
          ))}
          {preview ? (
            <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap rounded-md border border-border/50 bg-muted/25 p-2.5 font-mono text-[11.5px] leading-[1.55]">
              {preview}
            </pre>
          ) : null}
        </div>
      ) : field.type === "boolean" ? (
        <ChoiceRow
          choice={{ value: "true", label: "Yes" }}
          multi
          checked={value === true}
          busy={busy}
          onFocus={() => undefined}
          onToggle={() => onChange(field.key, value === true ? false : true)}
        />
      ) : (
        <input
          className={inputClass}
          disabled={busy}
          type={field.secret ? "password" : field.type === "number" ? "number" : "text"}
          value={typeof value === "string" || typeof value === "number" ? String(value) : ""}
          onChange={(event) => onChange(field.key, event.target.value)}
        />
      )}
      {field.companion ? (
        <div className="flex flex-col">
          <input
            className={inputClass}
            disabled={busy}
            type={field.companion.secret ? "password" : "text"}
            placeholder={field.companion.placeholder ?? field.companion.title}
            value={typeof values[field.companion.key] === "string" ? (values[field.companion.key] as string) : ""}
            onChange={(event) => onChange(field.companion!.key, event.target.value)}
          />
        </div>
      ) : null}
    </div>
  );
}

/** What the form sends: answered fields only, numbers as numbers. */
function contentOf(fields: readonly Field[], values: Values): Record<string, unknown> {
  const content: Record<string, unknown> = {};
  for (const field of fields) {
    const value = values[field.key];
    if (isAnswered(value)) {
      content[field.key] = field.type === "number" ? Number(value) : typeof value === "string" ? value.trim() : value;
    }
    const companion = field.companion ? values[field.companion.key] : undefined;
    if (field.companion && typeof companion === "string" && companion.trim()) {
      content[field.companion.key] = companion.trim();
    }
  }
  return content;
}

function FormBody({
  prompt,
  busy,
  onAnswer,
}: {
  readonly prompt: FormPrompt;
  readonly busy: boolean;
  readonly onAnswer: (answer: PromptAnswer) => void;
}) {
  const fields = useMemo(() => fieldsOf(prompt.schema), [prompt.schema]);
  const [values, setValues] = useState<Values>({});
  // A required question counts as answered by its companion too (Codex's note).
  const missing = fields.some(
    (field) =>
      field.required &&
      !isAnswered(values[field.key]) &&
      !(field.companion && isAnswered(values[field.companion.key])),
  );
  const submit = () => onAnswer({ action: "accept", content: contentOf(fields, values) });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!missing && !busy) submit();
      }}
    >
      <Header icon={<CircleHelpIcon aria-hidden className="size-4" />}>{prompt.message}</Header>
      <Indent>
      <div className="flex flex-col gap-3.5 pt-1">
        {fields.map((field) => (
          <FieldView
            key={field.key}
            field={field}
            values={values}
            busy={busy}
            onChange={(key, value) =>
              setValues((current) => ({
                ...current,
                [key]: typeof value === "function" ? (value as (previous: unknown) => unknown)(current[key]) : value,
              }))
            }
          />
        ))}
      </div>
      <div className="-ml-2 flex items-center gap-0.5 pt-2">
        <FooterButton type="submit" emphasis disabled={busy || missing} icon={<CheckIcon className="size-3.5" />}>
          Submit
        </FooterButton>
        <FooterButton disabled={busy} icon={<XIcon className="size-3.5" />} onClick={() => onAnswer({ action: "decline" })}>
          Decline
        </FooterButton>
        <FooterButton disabled={busy} onClick={() => onAnswer({ action: "cancel" })}>
          Dismiss
        </FooterButton>
      </div>
      </Indent>
    </form>
  );
}

function FooterButton({
  icon,
  children,
  type = "button",
  emphasis = false,
  disabled,
  onClick,
}: {
  readonly emphasis?: boolean;
  readonly icon?: ReactNode;
  readonly children: ReactNode;
  readonly type?: "button" | "submit";
  readonly disabled?: boolean;
  readonly onClick?: () => void;
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] transition-colors hover:bg-accent/40 hover:text-foreground disabled:opacity-40 disabled:hover:bg-transparent [&_svg]:text-muted-foreground/70",
        emphasis ? "bg-accent/45 text-foreground" : "text-muted-foreground/75",
      )}
    >
      {icon}
      {children}
    </button>
  );
}

/* ----------------------------------------------------------------------- url */

function UrlBody({
  prompt,
  busy,
  onAnswer,
}: {
  readonly prompt: UrlPrompt;
  readonly busy: boolean;
  readonly onAnswer: (answer: PromptAnswer) => void;
}) {
  return (
    <>
      <Header icon={<ExternalLinkIcon aria-hidden className="size-4" />}>{prompt.message}</Header>
      <Indent>
      <div className="truncate rounded-md border border-border/50 bg-muted/25 px-2.5 py-1.5 font-mono text-[11.5px]">
        {prompt.url}
      </div>
      <div className="-ml-2 flex items-center gap-0.5 pt-1.5">
        <FooterButton
          emphasis
          disabled={busy}
          icon={<ExternalLinkIcon className="size-3.5" />}
          onClick={() => window.open(prompt.url, "_blank", "noopener")}
        >
          Open
        </FooterButton>
        <FooterButton disabled={busy} icon={<CheckIcon className="size-3.5" />} onClick={() => onAnswer({ action: "accept" })}>
          Done
        </FooterButton>
        <FooterButton disabled={busy} onClick={() => onAnswer({ action: "cancel" })}>
          Cancel
        </FooterButton>
      </div>
      </Indent>
    </>
  );
}

export { fieldsOf as promptFieldsOf, contentOf as promptContentOf };
