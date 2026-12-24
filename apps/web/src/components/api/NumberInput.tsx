/** A small whole number with its name before it. Takes effect when it is a number in range. */
import { useEffect, useState } from "react";

export function NumberInput({ label, value, min, max, unit, disabled = false, onChange }: { label: string; value: number; min: number; max: number; unit?: string; disabled?: boolean; onChange: (value: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const typed = (next: string) => {
    const digits = next.replace(/\D/g, "");
    setText(digits);
    const number = Number(digits);
    if (digits !== "" && number >= min && number <= max) onChange(number);
  };
  return (
    <label className="flex items-center gap-1.5 text-muted-foreground text-xs">
      {label}
      <input
        className="h-6 rounded-md border border-input bg-background px-1.5 text-right font-mono text-foreground text-xs tabular-nums outline-none focus:border-ring disabled:opacity-60 dark:bg-input/32"
        disabled={disabled}
        inputMode="numeric"
        style={{ width: `${String(max).length + 2}ch` }}
        value={text}
        onBlur={() => setText(String(value))}
        onChange={(event) => typed(event.target.value)}
      />
      {unit}
    </label>
  );
}
