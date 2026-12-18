/** How each artifact kind is named and drawn — shared by the chip, the list, the tab and the panel header. */
import {
  AppWindowIcon,
  FileCodeIcon,
  FileTextIcon,
  ImageIcon,
  LayersIcon,
  WorkflowIcon,
  type LucideIcon,
} from "lucide-react";

import { cn } from "~/lib/utils";
import type { ArtifactKind } from "../../loop/artifacts";

/** Exhaustive, so a new kind fails the typecheck here. */
const KIND_PRESENTATION: Record<ArtifactKind, { readonly label: string; readonly icon: LucideIcon }> = {
  html: { label: "Page", icon: AppWindowIcon },
  markdown: { label: "Document", icon: FileTextIcon },
  code: { label: "Code", icon: FileCodeIcon },
  svg: { label: "Image", icon: ImageIcon },
  mermaid: { label: "Diagram", icon: WorkflowIcon },
};

export function artifactKindLabel(kind: ArtifactKind | null): string {
  return kind ? KIND_PRESENTATION[kind].label : "Artifact";
}

/** The kind's icon; a generic one while the kind is not known yet (a tab restored before its artifact loads). */
export function ArtifactKindIcon({
  kind,
  className,
}: {
  readonly kind: ArtifactKind | null;
  readonly className?: string;
}) {
  const Icon = kind ? KIND_PRESENTATION[kind].icon : LayersIcon;
  return <Icon aria-hidden className={cn("size-3.5 shrink-0", className)} />;
}
