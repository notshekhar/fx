import { isMacPlatform, isWindowsPlatform } from "../../lib/utils";
import { Button } from "../ui/button";
import type { FolderPicker } from "./useFolderPicker";

function getLocalFileManagerName(platform: string): string {
  if (isMacPlatform(platform)) {
    return "Finder";
  }
  if (isWindowsPlatform(platform)) {
    return "Explorer";
  }
  return "Files";
}

export function OpenInFileManagerButton({ picker }: { picker: FolderPicker }) {
  return (
    <Button
      variant="ghost"
      size="xs"
      className="h-auto px-2 text-muted-foreground text-xs hover:bg-transparent hover:text-foreground"
      disabled={picker.isPickingProjectFolder}
      onClick={() => {
        void picker.handleOpenProjectFromFileManager();
      }}
    >
      {`Open in ${getLocalFileManagerName(navigator.platform)}`}
    </Button>
  );
}
