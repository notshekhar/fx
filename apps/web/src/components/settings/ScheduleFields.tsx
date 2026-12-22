/**
 * The schedule part of the task form: a time and days, an interval, a
 * one-off time, or a webhook with its signature check and filters.
 */
import { PlusIcon, XIcon } from "lucide-react";

import type { WebhookFilterOp } from "../../loop/automation";
import { cn } from "../../lib/utils";
import { Field, PickSelect } from "../automation/fields";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Segmented } from "../ui/segmented";
import { Switch } from "../ui/switch";
import {
  EVERY_DAY,
  FILTER_OP_LABELS,
  SCHEDULE_MODE_OPTIONS,
  dayName,
  newFilter,
  type FilterDraft,
  type TaskDraft,
} from "./scheduledTaskForm";

type Change = (patch: Partial<TaskDraft>) => void;

const FILTER_OPS = Object.entries(FILTER_OP_LABELS).map(([value, label]) => ({
  value: value as WebhookFilterOp,
  label,
}));
const ENCODINGS = [
  { value: "hex" as const, label: "hex" },
  { value: "base64" as const, label: "base64" },
];

export function ScheduleFields({
  draft,
  timeZone,
  hasSecret,
  onChange,
}: {
  draft: TaskDraft;
  timeZone: string;
  hasSecret: boolean;
  onChange: Change;
}) {
  return (
    <>
      <Field label="Schedule">
        <Segmented
          options={SCHEDULE_MODE_OPTIONS}
          value={draft.scheduleMode}
          onChange={(scheduleMode) => onChange({ scheduleMode })}
        />
      </Field>
      {draft.scheduleMode === "fixed" ? (
        <FixedTimeFields draft={draft} timeZone={timeZone} onChange={onChange} />
      ) : null}
      {draft.scheduleMode === "interval" ? (
        <Field label="Run every" hint="In minutes. Intervals keep their pace across missed runs.">
          <Input
            aria-label="Run every"
            inputMode="numeric"
            value={draft.intervalMinutes}
            onChange={(event) => onChange({ intervalMinutes: event.target.value })}
          />
        </Field>
      ) : null}
      {draft.scheduleMode === "once" ? (
        <Field label="Run at" hint="Your local time. If oren is closed then, it runs when oren opens.">
          <Input
            aria-label="Run at"
            type="datetime-local"
            value={draft.runAt}
            onChange={(event) => onChange({ runAt: event.target.value })}
          />
        </Field>
      ) : null}
      {draft.scheduleMode === "webhook" ? (
        <WebhookFields draft={draft} hasSecret={hasSecret} onChange={onChange} />
      ) : null}
    </>
  );
}

function FixedTimeFields({
  draft,
  timeZone,
  onChange,
}: {
  draft: TaskDraft;
  timeZone: string;
  onChange: Change;
}) {
  const toggleDay = (day: number) =>
    onChange({
      weekdays: draft.weekdays.includes(day)
        ? draft.weekdays.filter((other) => other !== day)
        : [...draft.weekdays, day],
    });
  return (
    <>
      <Field
        label="Run at"
        hint={`In ${timeZone}. Skipped if oren was closed for more than 10 minutes past it.`}
      >
        <Input
          aria-label="Run at"
          type="time"
          value={draft.timeOfDay}
          onChange={(event) => onChange({ timeOfDay: event.target.value })}
        />
      </Field>
      <Field label="Run on">
        <div className="flex gap-1" role="group" aria-label="Days to run">
          {EVERY_DAY.map((day) => (
            <button
              key={day}
              type="button"
              aria-pressed={draft.weekdays.includes(day)}
              className={cn(
                "h-7 flex-1 cursor-pointer rounded-md text-xs transition-colors",
                draft.weekdays.includes(day)
                  ? "bg-foreground text-background"
                  : "bg-muted/60 text-muted-foreground hover:text-foreground",
              )}
              onClick={() => toggleDay(day)}
            >
              {dayName(day)}
            </button>
          ))}
        </div>
      </Field>
    </>
  );
}

function WebhookFields({
  draft,
  hasSecret,
  onChange,
}: {
  draft: TaskDraft;
  hasSecret: boolean;
  onChange: Change;
}) {
  return (
    <>
      <p className="text-xs leading-[1.45] text-muted-foreground/80">
        Each request runs the task. The prompt can use {"{{body.path}}"}, {"{{headers.name}}"},{" "}
        {"{{query.name}}"}, {"{{body}}"} and {"{{request}}"}. The URL appears after you save.
      </p>
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-[13px] font-medium text-foreground">Require signature</div>
          <p className="text-xs text-muted-foreground/80">
            Reject requests without a valid HMAC-SHA256 signature of the body.
          </p>
        </div>
        <Switch
          aria-label="Require signature"
          checked={draft.requireSignature}
          onCheckedChange={(checked) => onChange({ requireSignature: Boolean(checked) })}
        />
      </div>
      {draft.requireSignature ? (
        <div className="grid grid-cols-[1fr_7rem_6rem] gap-2">
          <Field label="Header">
            <Input
              aria-label="Header"
              className="font-mono"
              size="sm"
              value={draft.signatureHeader}
              onChange={(event) => onChange({ signatureHeader: event.target.value })}
            />
          </Field>
          <Field label="Prefix">
            <Input
              aria-label="Prefix"
              className="font-mono"
              placeholder="None"
              size="sm"
              value={draft.signaturePrefix}
              onChange={(event) => onChange({ signaturePrefix: event.target.value })}
            />
          </Field>
          <Field label="Encoding">
            <PickSelect
              label="Encoding"
              value={draft.signatureEncoding}
              options={ENCODINGS}
              onChange={(signatureEncoding) => onChange({ signatureEncoding })}
            />
          </Field>
        </div>
      ) : null}
      {draft.requireSignature ? (
        <Field label="Secret">
          <Input
            aria-label="Secret"
            type="password"
            placeholder={hasSecret ? "•••••• unchanged" : "The secret the sender signs with"}
            value={draft.secret}
            onChange={(event) => onChange({ secret: event.target.value })}
          />
        </Field>
      ) : null}
      <FilterRows filters={draft.filters} onChange={(filters) => onChange({ filters })} />
    </>
  );
}

function FilterRows({
  filters,
  onChange,
}: {
  filters: readonly FilterDraft[];
  onChange: (filters: readonly FilterDraft[]) => void;
}) {
  const change = (key: string, patch: Partial<FilterDraft>) =>
    onChange(filters.map((filter) => (filter.key === key ? { ...filter, ...patch } : filter)));
  return (
    <Field
      label="Filters"
      hint="Run only when every filter matches. A [] in the path matches any item of a list."
    >
      {filters.map((filter, index) => (
        <div className="flex items-center gap-1.5" key={filter.key}>
          <Input
            aria-label={`Filter ${index + 1} path`}
            className="w-2/5 font-mono"
            placeholder="body.action"
            size="sm"
            value={filter.path}
            onChange={(event) => change(filter.key, { path: event.target.value })}
          />
          <PickSelect
            label={`Filter ${index + 1} test`}
            className="w-32"
            value={filter.op}
            options={FILTER_OPS}
            onChange={(op) => change(filter.key, { op })}
          />
          {filter.op === "exists" ? (
            <span className="min-w-0 flex-1" />
          ) : (
            <Input
              aria-label={`Filter ${index + 1} value`}
              className="min-w-0 flex-1 font-mono"
              placeholder={filter.op === "in" ? "opened, reopened" : "opened"}
              size="sm"
              value={filter.value}
              onChange={(event) => change(filter.key, { value: event.target.value })}
            />
          )}
          <Button
            aria-label={`Remove filter ${index + 1}`}
            size="icon-xs"
            variant="ghost"
            onClick={() => onChange(filters.filter((other) => other.key !== filter.key))}
          >
            <XIcon className="size-3.5" />
          </Button>
        </div>
      ))}
      <Button
        size="xs"
        variant="ghost"
        className="-ms-2"
        onClick={() => onChange([...filters, newFilter()])}
      >
        <PlusIcon className="size-3.5" />
        Add filter
      </Button>
    </Field>
  );
}
