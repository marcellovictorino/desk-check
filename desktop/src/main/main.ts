import { app, BrowserWindow, ipcMain, Menu, protocol, screen, session, Tray } from "electron";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { flyoutPosition, trayClickOpens } from "../core/flyout.ts";
import { contentPolicy, isAllowedRequest, panelOrigin } from "./lockdown.ts";

// The panel and everything it loads come from the app's own files through this scheme, so the
// page has an origin of its own that the content policy and the request filter can name.
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const panelWidth = 340;
/** Windows has a notification area for a tray flyout; elsewhere the panel lives in a window. */
const useTray = process.platform === "win32";
const root = path.join(__dirname, "renderer");

let panel: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
/** When the flyout last hid because it lost focus, in milliseconds since the epoch. */
let blurHiddenAt = 0;

const mime: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".task": "application/octet-stream",
};

async function serveAppFile(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const file = path.normalize(path.join(root, decodeURIComponent(url.pathname)));
  if (url.host !== "desk-check" || !file.startsWith(root + path.sep)) {
    return new Response("Not found", { status: 404 });
  }
  try {
    const body = await readFile(file);
    return new Response(body, {
      headers: {
        "content-type": mime[path.extname(file)] ?? "application/octet-stream",
        "content-security-policy": contentPolicy,
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

function lockDown(): void {
  const s = session.defaultSession;
  // Every request outside the app's own files is cancelled before it leaves, whoever makes it.
  s.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !isAllowedRequest(details.url) }));
  // Spelling dictionaries are the one thing Electron would otherwise download on its own.
  s.setSpellCheckerEnabled(false);
  // The panel may use the camera and nothing else: no microphone, location, notifications or others.
  s.setPermissionRequestHandler((contents, permission, callback, details) => {
    const videoOnly =
      permission === "media" &&
      "mediaTypes" in details &&
      (details.mediaTypes ?? []).length > 0 &&
      (details.mediaTypes ?? []).every((t) => t === "video");
    callback(videoOnly && contents.getURL().startsWith(panelOrigin));
  });
  s.setPermissionCheckHandler((_contents, permission, origin) => permission === "media" && origin.startsWith(panelOrigin));
  app.on("web-contents-created", (_event, contents) => {
    contents.on("will-navigate", (event) => event.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: "deny" }));
    contents.on("will-attach-webview", (event) => event.preventDefault());
  });
}

function createPanel(): BrowserWindow {
  const win = new BrowserWindow({
    width: panelWidth,
    height: 240,
    useContentSize: true,
    show: false,
    title: "Desk Check",
    backgroundColor: "#1e1e1e",
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    autoHideMenuBar: true,
    ...(useTray ? { frame: false, skipTaskbar: true, alwaysOnTop: true, movable: false, minimizable: false } : {}),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      // A check started in the flyout keeps reading frames if the flyout hides before it ends.
      backgroundThrottling: false,
    },
  });
  win.removeMenu();
  const url = new URL(`${panelOrigin}/index.html`);
  url.searchParams.set("version", app.getVersion());
  url.searchParams.set("platform", process.platform);
  void win.loadURL(url.toString());
  if (useTray) {
    win.on("blur", () => {
      blurHiddenAt = Date.now();
      win.hide();
    });
    // Alt+F4 closes the focused flyout; the tray still needs it, so it only hides until Desk Check quits.
    win.on("close", (event) => {
      if (quitting) return;
      event.preventDefault();
      win.hide();
    });
  } else {
    win.once("ready-to-show", () => win.show());
  }
  return win;
}

function showFlyout(): void {
  if (!panel || !tray) return;
  const bounds = tray.getBounds();
  const display = bounds.width > 0 ? screen.getDisplayMatching(bounds) : screen.getPrimaryDisplay();
  const [width, height] = panel.getSize() as [number, number];
  const at = flyoutPosition(bounds, { width, height }, display.workArea);
  panel.setPosition(Math.round(at.x), Math.round(at.y));
  panel.show();
  panel.focus();
}

function toggleFlyout(): void {
  if (!panel) return;
  if (trayClickOpens(panel.isVisible(), blurHiddenAt, Date.now())) showFlyout();
  else panel.hide();
}

function createTray(): Tray {
  const t = new Tray(path.join(__dirname, "assets", "tray.png"));
  t.setToolTip("Desk Check");
  t.on("click", toggleFlyout);
  t.on("right-click", () =>
    t.popUpContextMenu(
      Menu.buildFromTemplate([
        { label: "Open Desk Check", click: showFlyout },
        { type: "separator" },
        { label: "Quit Desk Check", click: () => app.quit() },
      ]),
    ),
  );
  return t;
}

// The eye finder needs WebGL even on the CPU. A Linux computer without a graphics driver Chromium
// accepts has none, and then the finder stops after the first frame; software WebGL fixes that.
if (process.platform === "linux") app.commandLine.appendSwitch("enable-unsafe-swiftshader");

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Starting Desk Check again opens the panel of the copy already running.
  app.on("second-instance", () => {
    if (useTray) showFlyout();
    else panel?.show();
  });
  app.whenReady().then(() => {
    lockDown();
    protocol.handle("app", serveAppFile);
    // The panel sizes the window to fit what it shows.
    ipcMain.on("fit-height", (event, height: unknown) => {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win || typeof height !== "number" || !(height > 0)) return;
      win.setContentSize(panelWidth, Math.min(Math.ceil(height), 720));
      if (useTray && win.isVisible()) showFlyout();
    });
    ipcMain.on("quit", () => app.quit());
    panel = createPanel();
    if (useTray) {
      tray = createTray();
      // Windows tucks a new tray icon under the ^ arrow, so the first sight of the panel is at start.
      panel.once("ready-to-show", showFlyout);
    }
  });
  app.on("before-quit", () => {
    quitting = true;
  });
  app.on("window-all-closed", () => {
    if (!useTray) app.quit();
  });
}
