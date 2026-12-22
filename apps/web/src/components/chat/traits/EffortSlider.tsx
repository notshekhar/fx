import { type CSSProperties, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "~/lib/utils";

interface EffortOption {
  id: string;
  label: string;
  isDefault?: boolean | undefined;
}

/** Where a key moves the thumb to, or null for a key the slider does not take. */
function sliderIndexForKey(key: string, index: number, lastIndex: number): number | null {
  if (key === "ArrowLeft" || key === "ArrowDown") return index - 1;
  if (key === "ArrowRight" || key === "ArrowUp") return index + 1;
  if (key === "Home") return 0;
  return key === "End" ? lastIndex : null;
}

const lastIndexOf = (options: ReadonlyArray<EffortOption>) => Math.max(1, options.length - 1);

/** How far along the rail a stop sits. */
const percentOf = (index: number, options: ReadonlyArray<EffortOption>) =>
  (index / lastIndexOf(options)) * 100;

/**
 * Effort as a slider, the way Claude Code draws it: "Faster" to "Smarter",
 * one stop per level, the provider's default marked "Recommended". A radio
 * list made every level look like an unrelated choice; this one reads as the
 * single dial it is.
 */
export function EffortSlider({
  label,
  options,
  value,
  disabled,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<EffortOption>;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.id === value),
  );
  const selected = options[selectedIndex];
  const defaultIndex = options.findIndex((option) => option.isDefault);
  const percent = (index: number) => percentOf(index, options);
  const select = (index: number) => {
    const next = options[Math.min(options.length - 1, Math.max(0, index))];
    if (next && next.id !== value) onChange(next.id);
  };
  // The level's color, from "faster" green to "smarter" orange, so how much
  // thinking you asked for reads before the label does.
  const levelColor = `color-mix(in oklch, var(--effort-smarter) ${percent(selectedIndex)}%, var(--effort-faster))`;

  return (
    <div
      className="w-60 px-2 pt-1.5 pb-2 [--effort-faster:#10b981] [--effort-smarter:#e8743b]"
      style={{ "--effort-level": levelColor } as CSSProperties}
    >
      <div className="flex items-baseline gap-1.5 text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium text-(--effort-level) transition-colors">
          {selected?.label}
        </span>
      </div>
      <div className="mt-2.5 flex justify-between text-[11px] text-muted-foreground">
        <span>Faster</span>
        <span>Smarter</span>
      </div>
      <EffortTrack
        label={label}
        options={options}
        selectedIndex={selectedIndex}
        disabled={disabled}
        onSelect={select}
      />
      {defaultIndex >= 0 ? (
        <div className="relative mx-2.5 mt-1 h-4 text-[11px] text-muted-foreground">
          <span
            className="absolute -translate-x-1/2 whitespace-nowrap"
            style={{ left: `clamp(1.75rem, ${percent(defaultIndex)}%, calc(100% - 1.75rem))` }}
          >
            Recommended
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** The track and its thumb: drag it, click a stop, or use the arrow keys. */
function EffortTrack({
  label,
  options,
  selectedIndex,
  disabled,
  onSelect,
}: {
  label: string;
  options: ReadonlyArray<EffortOption>;
  selectedIndex: number;
  disabled: boolean;
  onSelect: (index: number) => void;
}) {
  const railRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const lastIndex = lastIndexOf(options);
  // Snap a pointer position to the nearest stop on the inner rail.
  const selectAtPointer = (clientX: number) => {
    const rail = railRef.current;
    if (!rail) return;
    const bounds = rail.getBoundingClientRect();
    const fraction = bounds.width > 0 ? (clientX - bounds.left) / bounds.width : 0;
    onSelect(Math.round(Math.min(1, Math.max(0, fraction)) * lastIndex));
  };
  const handleKeyDown = (event: KeyboardEvent) => {
    if (disabled) return;
    const index = sliderIndexForKey(event.key, selectedIndex, lastIndex);
    if (index === null) return;
    event.preventDefault();
    event.stopPropagation();
    onSelect(index);
  };
  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus({ preventScroll: true });
    setDragging(true);
    selectAtPointer(event.clientX);
  };

  return (
    <div
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={options.length - 1}
      aria-valuenow={selectedIndex}
      aria-valuetext={options[selectedIndex]?.label}
      aria-disabled={disabled}
      className={cn(
        "relative mt-1.5 h-5 touch-none rounded-md bg-muted outline-hidden ring-ring select-none focus-visible:ring-2",
        disabled ? "opacity-50" : dragging ? "cursor-grabbing" : "cursor-pointer",
      )}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerMove={(event) => {
        if (!dragging) return;
        selectAtPointer(event.clientX);
      }}
      onPointerUp={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
        setDragging(false);
      }}
      onPointerCancel={() => setDragging(false)}
    >
      {/* Stops sit on an inner rail inset by half a thumb, so the first
          and last land inside the track's rounded ends. */}
      <div ref={railRef} className="absolute inset-y-0 right-2.5 left-2.5">
        <EffortRail options={options} selectedIndex={selectedIndex} dragging={dragging} />
      </div>
    </div>
  );
}

/** What is on the rail: the filled part, a dot per stop, and the thumb. */
function EffortRail({
  options,
  selectedIndex,
  dragging,
}: {
  options: ReadonlyArray<EffortOption>;
  selectedIndex: number;
  dragging: boolean;
}) {
  const percent = (index: number) => percentOf(index, options);
  return (
    <>
      <div
        aria-hidden
        className={cn(
          "absolute inset-y-0 -left-2.5 rounded-md bg-[color-mix(in_oklch,var(--effort-level)_28%,transparent)]",
          !dragging && "transition-[width,background-color] duration-150 ease-out",
        )}
        style={{ width: `calc(${percent(selectedIndex)}% + 1.25rem)` }}
      />
      {options.map((option, index) => (
        <span
          key={option.id}
          aria-hidden
          title={option.label}
          className="absolute top-0 flex h-5 w-5 -translate-x-1/2 items-center justify-center"
          style={{ left: `${percent(index)}%` }}
        >
          {index === selectedIndex ? null : (
            <span
              className={cn(
                "size-1 rounded-full",
                index < selectedIndex
                  ? "bg-[color-mix(in_oklch,var(--effort-level)_70%,var(--foreground))]"
                  : "bg-muted-foreground/45",
              )}
            />
          )}
        </span>
      ))}
      {/* The thumb, drawn once and moved, so a drag slides it between
          stops instead of popping it from one to the next. */}
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute top-0.5 h-4 w-2.5 -translate-x-1/2 rounded-[4px] border-[1.5px] border-(--effort-level) bg-background shadow-sm",
          !dragging && "transition-[left,border-color] duration-150 ease-out",
        )}
        style={{ left: `${percent(selectedIndex)}%` }}
      />
    </>
  );
}
