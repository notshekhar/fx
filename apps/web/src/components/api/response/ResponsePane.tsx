/** What came back for a tab's request, or that it is still on its way. */
import type { ApiResponse, SendResult } from "@oren/api-client";
import { BookmarkPlusIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { durationText, sizeText, statusTone } from "~/api/format";
import { type Send, sends } from "~/api/sends";
import { useSection } from "~/api/tabSections";
import { cn } from "~/lib/utils";

import { Spinner } from "../../ui/spinner";
import { Centered } from "../../workbench/Centered";
import { IconButton } from "../../workbench/IconButton";
import { modLabel } from "../../workbench/shortcutLabel";
import { EventLog } from "../live/EventLog";
import { type Section, SectionTabs } from "../SectionTabs";
import { BodyView } from "./BodyView";
import { ConsoleView, HeaderList, SentView, TestList } from "./ReportViews";

type ResponseSection = "body" | "events" | "headers" | "tests" | "console" | "sent";

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, []);
  return <span className="tabular-nums">{durationText(Math.max(0, now - since))}</span>;
}

function StatusLine({ response }: { response: ApiResponse }) {
  const { status, statusText, durationMs, size } = response;
  return (
    <span className="flex shrink-0 items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
      <span className={cn("max-w-32 truncate font-medium", statusTone(status))}>
        {status} {statusText}
      </span>
      <span>{durationText(durationMs)}</span>
      <span>{sizeText(size)}</span>
    </span>
  );
}

function sectionsOf({ response, report, sent }: SendResult, { streaming, events }: Send): Section<ResponseSection>[] {
  const failed = report.tests.filter(({ passed }) => !passed).length + report.errors.length;
  return [
    ...(streaming ? [{ id: "events", label: "Events", count: events.length } as const] : []),
    ...(response ? [{ id: "body", label: "Body" } as const, { id: "headers", label: "Headers", count: response.headers.length } as const] : []),
    { id: "tests", label: failed > 0 ? `Tests · ${failed} failed` : "Tests", count: failed > 0 ? 0 : report.tests.length },
    { id: "console", label: "Console", count: report.logs.length },
    ...(sent ? [{ id: "sent", label: "Sent" } as const] : []),
  ];
}

/** It failed before anything went out or ran, so the error is all there is. */
function saysNothingElse({ response, error, sent, report }: SendResult): boolean {
  return error !== null && !response && !sent && report.tests.length + report.errors.length + report.logs.length === 0;
}

function Failure({ message }: { message: string }) {
  return <p className="shrink-0 select-text whitespace-pre-wrap break-words border-border/50 border-b bg-destructive/8 px-3 py-2 text-destructive text-xs">{message}</p>;
}

function SectionBody({ tabId, section, result, send }: { tabId: string; section: ResponseSection; result: SendResult; send: Send }) {
  const { response, report, sent } = result;
  if (section === "body" && response) return <BodyView response={response} tabId={tabId} />;
  if (section === "events") return <EventLog send={send} tabId={tabId} />;
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      {section === "headers" && response ? <HeaderList headers={response.headers} /> : null}
      {section === "tests" ? <TestList report={report} /> : null}
      {section === "console" ? <ConsoleView report={report} /> : null}
      {section === "sent" && sent ? <SentView sent={sent} /> : null}
    </div>
  );
}

function Finished({ tabId, send, result, onSaveExample }: { tabId: string; send: Send; result: SendResult; onSaveExample?: ((response: ApiResponse) => void) | undefined }) {
  const sections = sectionsOf(result, send);
  const [picked, pick] = useSection<ResponseSection>(tabId, "response", sections[0]!.id);
  const section = sections.some(({ id }) => id === picked) ? picked : sections[0]!.id;
  const { response, error, skipped } = result;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SectionTabs sections={sections} value={section} onChange={pick}>
        {response ? <StatusLine response={response} /> : null}
        {response && onSaveExample ? (
          <IconButton disabled={response.text === null} hint={response.text === null ? "Only text can be mocked" : ""} label="Save as a mock example" onClick={() => onSaveExample(response)}>
            <BookmarkPlusIcon />
          </IconButton>
        ) : null}
      </SectionTabs>
      {error ? <Failure message={error} /> : null}
      {skipped ? <p className="shrink-0 border-border/50 border-b px-3 py-2 text-muted-foreground text-xs">A script skipped this request.</p> : null}
      <SectionBody result={result} section={section} send={send} tabId={tabId} />
    </div>
  );
}

export function ResponsePane({ tabId, onSaveExample }: { tabId: string; onSaveExample?: (response: ApiResponse) => void }) {
  const send = sends.useTab(tabId);
  if (!send) {
    return (
      <Centered>
        <p>{modLabel("↵")} sends the request. The response shows here.</p>
      </Centered>
    );
  }
  if (send.result && saysNothingElse(send.result)) return <Failure message={send.result.error!} />;
  if (send.result) return <Finished result={send.result} send={send} tabId={tabId} onSaveExample={onSaveExample} />;
  if (send.error) return <Failure message={send.error} />;
  if (send.streaming) return <EventLog send={send} tabId={tabId} />;
  return (
    <Centered>
      <Spinner className="size-4" />
      <Elapsed since={send.startedAt} />
    </Centered>
  );
}
