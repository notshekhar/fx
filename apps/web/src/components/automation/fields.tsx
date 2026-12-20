/** Form pieces shared by the scheduled-task and workflow dialogs. */
import type { ReactNode } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="text-[13px] font-medium text-foreground">{label}</div>
      {children}
      {hint ? <p className="text-xs leading-[1.45] text-muted-foreground/80">{hint}</p> : null}
    </div>
  );
}

/** A dropdown of named values; a value not in the list still shows as itself. */
export function PickSelect<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  className?: string;
}) {
  const shown = options.some((option) => option.value === value)
    ? options
    : [{ value, label: value }, ...options];
  return (
    <Select value={value} onValueChange={(next) => next && onChange(next as T)}>
      <SelectTrigger aria-label={label} size="sm" className={className ?? "w-full"}>
        <SelectValue>
          {(current: string) => shown.find((option) => option.value === current)?.label ?? current}
        </SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className="max-h-72">
        {shown.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function FormError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p className="text-[13px] text-destructive" role="alert">
      {error}
    </p>
  );
}

/** A date and time, as rows show when something happened. */
export function formatStamp(at: number): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(at);
}
