import "./storageMigration";
import React from "react";
import ReactDOM from "react-dom/client";
import { createHashHistory, createBrowserHistory } from "@tanstack/react-router";

import "@fontsource-variable/dm-sans/index.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "./index.css";
import "./themes/registerSyntaxThemes";

import { isElectron } from "./env";
import { getRouter } from "./router";
import {
  syncDocumentElectronPlatformClasses,
  syncDocumentWindowControlsOverlayClass,
} from "./lib/windowControlsOverlay";
import { AppRoot } from "./AppRoot";
import { installSelectionShimmer } from "./lib/selectionShimmer";
import { installZoom } from "./lib/zoom";
import { installUnseenThreads } from "./lib/unseenThreads";
import { loopWindow } from "./loop/transport";
import { clientThreadIdFor } from "./loop/handlers/dispatch";
import { environmentOfThread } from "./state/entities";
import { installAppActivity } from "./lib/appActivity";

// Electron loads the app from a file-backed shell, so hash history avoids path resolution issues.
const history = isElectron ? createHashHistory() : createBrowserHistory();

const router = getRouter(history);

installAppActivity();

if (isElectron) {
  syncDocumentElectronPlatformClasses(navigator.platform);
  syncDocumentWindowControlsOverlayClass();
}

installZoom();
installSelectionShimmer();
installUnseenThreads((listener) => history.subscribe(listener));

// A prompt's notification was clicked (desktop shell): open its thread.
loopWindow()?.onOpenSession?.((sessionId) => {
  const threadId = clientThreadIdFor(sessionId);
  void router.navigate({
    to: "/$environmentId/$threadId",
    params: { environmentId: environmentOfThread(threadId), threadId },
  });
});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <AppRoot router={router} />
  </React.StrictMode>,
);
