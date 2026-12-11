import { contextBridge, ipcRenderer } from "electron";

// The panel's only ways to reach the app: fit the window to its content, and quit.
contextBridge.exposeInMainWorld("deskCheck", {
  fitHeight: (height: number) => ipcRenderer.send("fit-height", height),
  quit: () => ipcRenderer.send("quit"),
});
