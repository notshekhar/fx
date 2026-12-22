import { getCommandPaletteInputPlaceholder } from "../CommandPalette.logic";
import { CommandPaletteContent } from "../CommandPaletteContent";
import { CommandPaletteResults } from "../CommandPaletteResults";
import { remoteProjectInputPlaceholder } from "./addProjectSources";
import { OpenInFileManagerButton } from "./OpenInFileManagerButton";
import { PathSubmitButton, RepositorySubmitButton } from "./PaletteSubmitButtons";
import { RepositoryContext } from "./RepositoryContext";
import { paletteEmptyMessage, paletteInputProps } from "./paletteInputProps";
import { type OpenCommandPaletteProps, type Palette, usePalette } from "./usePalette";

/** The submit button inside the input, on the steps that have something to submit. */
function submitButton(palette: Palette) {
  const { view, target, browse, clone, submit, submitPath } = palette;
  if (view.addProjectCloneFlow?.step === "repository") {
    return <RepositorySubmitButton submit={submit} clone={clone} />;
  }
  if (!browse.isBrowsing) return null;
  return (
    <PathSubmitButton
      submit={submit}
      target={target}
      relativePathNeedsActiveProject={browse.relativePathNeedsActiveProject}
      isRemoteProjectPending={clone.isRemoteProjectPending}
      onSubmit={submitPath}
    />
  );
}

function PaletteResults({ palette }: { palette: Palette }) {
  const { data, view, browse, submit, keys } = palette;
  const emptyStateMessage = paletteEmptyMessage({
    flow: view.addProjectCloneFlow,
    relativePathNeedsActiveProject: browse.relativePathNeedsActiveProject,
    willCreateProjectPath: submit.willCreateProjectPath,
    isSearchingThreads: palette.isSearchingThreads,
  });
  return (
    <CommandPaletteResults
      groups={palette.groups}
      highlightedItemValue={view.highlightedItemValue}
      isActionsOnly={view.isActionsOnly}
      keybindings={data.keybindings}
      onExecuteItem={keys.executeItem}
      {...(emptyStateMessage ? { emptyStateMessage } : {})}
    />
  );
}

/** The command palette's own contents, mounted while it is open. */
export function OpenCommandPaletteDialog(props: OpenCommandPaletteProps) {
  const palette = usePalette(props);
  const { view, browse, submit, picker, isSubmenu } = palette;
  const { addProjectCloneFlow } = view;
  const { isBrowsing } = browse;
  const footerActionLabel =
    addProjectCloneFlow?.step === "repository"
      ? (submit.remoteProjectButtonLabel ?? "Continue")
      : !submit.canSubmitBrowsePath || submit.hasHighlightedBrowseItem
        ? "Select"
        : undefined;

  return (
    <CommandPaletteContent
      key={`${view.viewStack.length}-${view.browseGeneration}-${isBrowsing}-${addProjectCloneFlow?.step ?? "none"}`}
      aria-label="Command palette"
      autoHighlight={isBrowsing || addProjectCloneFlow !== null ? false : "always"}
      footerActionLabel={footerActionLabel}
      footerTrailing={
        picker.canOpenProjectFromFileManager ? <OpenInFileManagerButton picker={picker} /> : null
      }
      inputAccessory={submitButton(palette)}
      inputProps={{
        ...paletteInputProps({
          view,
          isBrowsing,
          isSubmenu,
          placeholder:
            remoteProjectInputPlaceholder(addProjectCloneFlow) ??
            getCommandPaletteInputPlaceholder(palette.paletteMode),
          willCreateProjectPath: submit.willCreateProjectPath,
        }),
        onKeyDown: palette.keys.handleKeyDown,
      }}
      mode="none"
      onItemHighlighted={(value) => {
        view.setHighlightedItemValue(typeof value === "string" ? value : null);
      }}
      onValueChange={view.handleQueryChange}
      panelClassName="max-h-[min(28rem,70vh)]"
      showBackHint={isSubmenu}
      value={view.query}
    >
      <RepositoryContext flow={addProjectCloneFlow} />
      <PaletteResults palette={palette} />
    </CommandPaletteContent>
  );
}
