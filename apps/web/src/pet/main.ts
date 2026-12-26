/** The page in the pet's window (pet.html). The pets are pet-engine's; what the first one says about the threads is oren's. */
import { startPetPage } from "pet-engine/desktop/page";

import { loopPet, loopWindow } from "../loop/transport/desktopBridge";
import { ThreadBubble } from "./threadBubble";

const app = loopPet();
if (app) {
  startPetPage(app, {
    zoomFactor: () => loopWindow()?.zoomFactor?.() ?? 1,
    extra: new ThreadBubble((sessionId) => void app.openThread(sessionId)),
  });
}
