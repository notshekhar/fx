import { ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { cn } from "~/lib/utils";
import { ScrollArea } from "~/components/ui/scroll-area";
import { fileBreadcrumbs } from "../filePath";

/** The file's folders and name, scrolled so the name is in view. */
export function FileBreadcrumbs({
  projectName,
  relativePath,
}: {
  projectName: string;
  relativePath: string;
}) {
  const breadcrumbRef = useRef<HTMLDivElement>(null);
  const breadcrumbs = useMemo(
    () => fileBreadcrumbs(projectName, relativePath),
    [projectName, relativePath],
  );

  useEffect(() => {
    const currentCrumb = breadcrumbRef.current?.querySelector<HTMLElement>(
      "[data-current-file-crumb='true']",
    );
    currentCrumb?.scrollIntoView({ block: "nearest", inline: "end" });
  }, [relativePath]);

  return (
    <ScrollArea
      ref={breadcrumbRef}
      hideScrollbars
      scrollFade
      className="min-w-0 flex-1 rounded-none"
      data-file-breadcrumbs
    >
      <div className="flex h-full w-max min-w-full items-center text-xs">
        {breadcrumbs.map((crumb, index) => (
          <div
            key={crumb.path || "project"}
            className="flex min-w-0 shrink-0 items-center"
            data-current-file-crumb={crumb.kind === "file"}
          >
            {index > 0 ? (
              <ChevronRight className="mx-1 size-3.5 shrink-0 text-muted-foreground/80" />
            ) : null}
            <span
              className={cn(
                "max-w-40 truncate",
                crumb.kind === "file"
                  ? "font-medium text-foreground"
                  : "text-muted-foreground",
              )}
              title={crumb.path || projectName}
            >
              {crumb.label}
            </span>
          </div>
        ))}
      </div>
    </ScrollArea>
  );
}
