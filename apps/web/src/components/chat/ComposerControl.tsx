import type { ComponentProps, ComponentType, SVGProps } from "react";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
// The same `xs` size as the run-context controls (checkout, branch) sharing
// the toolbar under the input box, so the whole row reads at one size.
const composerControlClassName =
  "gap-1.5 px-2 text-muted-foreground/70 transition-none hover:text-foreground/80 [&_svg[data-composer-control-icon]]:mx-0 [&_svg[data-composer-control-chevron]]:-mx-0.5";

export function ComposerControl({
  className,
  size = "xs",
  variant = "ghost",
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <Button
      className={cn(composerControlClassName, className)}
      size={size}
      variant={variant}
      {...props}
    />
  );
}

export function ComposerControlIcon({
  icon: Icon,
  className,
  opticalSize = "default",
}: {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  className?: string | undefined;
  opticalSize?: "default" | "large";
}) {
  return (
    <Icon
      aria-hidden="true"
      className={cn("shrink-0", opticalSize === "large" ? "size-4" : "size-3.5", className)}
      data-composer-control-icon
    />
  );
}

/**
 * Footer controls carry no dropdown chevron, the way Delta's don't: the label
 * itself reads as the button. Kept as a component so the call sites stay put.
 */
export function ComposerControlChevron() {
  return null;
}

