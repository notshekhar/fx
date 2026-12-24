/** What came with a response: headers, tests, script output, the request as it went out. */
import type { HeaderPair, ScriptReport, SentRequest } from "@oren/api-client";
import { CheckIcon, XIcon } from "lucide-react";

import { cn } from "~/lib/utils";

import { Centered } from "../../workbench/Centered";
import { CodeText } from "../editor/CodeText";
import { MethodTag } from "../ExplorerRowContent";
import { PartTitle } from "../RowTable";
import { UrlText } from "./UrlText";

export function contentTypeOf(headers: readonly HeaderPair[]): string {
  return headers.find(([name]) => name.toLowerCase() === "content-type")?.[1] ?? "";
}

export function HeaderList({ headers }: { headers: readonly HeaderPair[] }) {
  return (
    <dl className="select-text font-mono text-xs">
      {headers.map(([name, value], index) => (
        <div key={index} className="flex gap-3 border-border/50 border-b px-3 py-1.5">
          <dt className="w-[36%] shrink-0 break-words text-muted-foreground">{name}</dt>
          <dd className="min-w-0 flex-1 break-all">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function TestList({ report }: { report: ScriptReport }) {
  const { tests, errors } = report;
  if (tests.length === 0 && errors.length === 0) return <Centered>No tests ran. Add some under Tests.</Centered>;
  return (
    <ul className="select-text text-xs">
      {errors.map((error, index) => (
        <li key={index} className="whitespace-pre-wrap break-words border-border/50 border-b bg-destructive/8 px-3 py-2 font-mono text-destructive">
          {error}
        </li>
      ))}
      {tests.map(({ name, passed, error }, index) => (
        <li key={index} className="flex gap-2 border-border/50 border-b px-3 py-2">
          {passed ? <CheckIcon className="mt-px size-3.5 shrink-0 text-success" /> : <XIcon className="mt-px size-3.5 shrink-0 text-destructive" />}
          <div className="min-w-0">
            <p className="break-words">{name}</p>
            {error ? <p className="whitespace-pre-wrap break-words font-mono text-[11px] text-destructive">{error}</p> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

const LEVEL_TONES: Readonly<Record<string, string>> = { error: "text-destructive", warn: "text-warning" };

export function ConsoleView({ report }: { report: ScriptReport }) {
  const { logs, changed } = report;
  if (logs.length === 0 && changed.length === 0) return <Centered>Nothing was logged by the scripts.</Centered>;
  return (
    <div className="select-text font-mono text-xs">
      {logs.map(({ phase, level, text }, index) => (
        <div key={index} className={cn("flex gap-3 border-border/50 border-b px-3 py-1.5", LEVEL_TONES[level])}>
          <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{text}</span>
          <span className="shrink-0 font-sans text-[11px] text-muted-foreground/70">{phase}</span>
        </div>
      ))}
      {changed.map((line, index) => (
        <div key={index} className="border-border/50 border-b px-3 py-1.5 text-muted-foreground">
          {line}
        </div>
      ))}
    </div>
  );
}

export function SentView({ sent }: { sent: SentRequest }) {
  return (
    <div className="select-text">
      <p className="flex gap-2 border-border/50 border-b px-3 py-2 font-mono text-xs">
        <MethodTag className="mt-[3px]" method={sent.method} type="http" />
        <UrlText url={sent.url} />
      </p>
      <HeaderList headers={sent.headers} />
      {sent.body ? (
        <>
          <PartTitle>Body</PartTitle>
          <CodeText contentType={contentTypeOf(sent.headers)} label="The body sent" text={sent.body} />
        </>
      ) : null}
    </div>
  );
}
