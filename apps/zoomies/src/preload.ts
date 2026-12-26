import { contextBridge, ipcRenderer } from "electron";

import { petBridge } from "pet-engine/desktop/bridge";

import { DEV_BUILD_FLAG, LOGIN_CHANNELS, type ZoomiesBridge } from "./settingsBridge";

const bridge: ZoomiesBridge = {
  pet: petBridge(process.argv.includes(DEV_BUILD_FLAG)),
  login: {
    read: () => ipcRenderer.invoke(LOGIN_CHANNELS.read),
    set: (isOn) => ipcRenderer.invoke(LOGIN_CHANNELS.set, isOn),
  },
};
contextBridge.exposeInMainWorld("zoomies", bridge);
