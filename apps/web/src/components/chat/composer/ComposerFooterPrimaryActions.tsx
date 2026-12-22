import { type ComponentProps, memo } from "react";
import { ComposerPrimaryActions } from "../ComposerPrimaryActions";

export const ComposerFooterPrimaryActions = memo(function ComposerFooterPrimaryActions(
  props: ComponentProps<typeof ComposerPrimaryActions>,
) {
  return (
    <>
      {props.isPreparingWorktree ? (
        <span className="text-muted-foreground/80 text-xs">Preparing worktree...</span>
      ) : null}
      <ComposerPrimaryActions {...props} />
    </>
  );
});
