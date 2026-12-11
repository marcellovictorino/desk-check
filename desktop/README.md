# Desk Check for Windows and Linux

A prototype of Desk Check for Windows and Linux, built with Electron and TypeScript. The Mac app
stays the Swift menu bar app in `Sources/`; this folder does not change it.

This first slice does one thing: **Check desk**. It opens the webcam, finds your eyes in a few
frames, closes the webcam and says, in centimetres, how to move your screen. Live, setups,
presets, the settings file, the keyboard shortcut and the `deskcheck://` link come in later slices.

## Where it lives

- **Windows:** an icon in the notification area by the clock. Click it to open the panel above
  the taskbar; click anywhere else to close it. Right-click it to quit. Windows may put a new
  icon under the **^** arrow at first, so the panel also opens once when Desk Check starts; drag
  the icon onto the taskbar to keep it in sight.
- **Linux (and macOS, for development):** a small window. Closing it quits Desk Check.

## What it assumes

There are no settings yet, so every check assumes what the Mac app assumes before you measure
anything: a webcam with a typical 70-degree field of view, not calibrated, on top of an
external screen whose top edge is 45 cm above the desk. Distances are estimates until a later
slice adds calibration.

## Privacy and the offline promise

- Each camera frame is analysed in memory and dropped. Only the eye positions are kept, for the
  length of one check. Nothing is drawn, saved or sent.
- The eye finder is Google's MediaPipe Face Landmarker. Its code and face model are inside the
  app and run on your computer; the app never downloads them.
- The app cancels every request that does not come from its own files, before it leaves the
  computer, and its panel runs under a content policy that allows only those files. The camera
  is the only permission the panel can get.

**This is weaker than the Mac app's protection.** On the Mac, the operating system's App
Sandbox stops Desk Check from using the network at all, whatever its code does. Here the block
is the app's own code, inside its own web session: it is what keeps the panel offline, but the
operating system does not enforce it. If you want the same guarantee on Windows or Linux, add a
firewall rule that blocks Desk Check.

## Try the prototype on Windows

The installer is not published as a release yet. Each run of the **Desktop** workflow on the
`desktop` branch keeps it as a download for 14 days. Install only from that branch's runs: a pull
request's run builds code that has not been reviewed yet, and can offer a file with the same name.
Signed build provenance (GitHub artifact attestations, checked before installing) would be a real
guard; the prototype does not have it yet.

1. Open the [Desktop runs of the `desktop` branch](https://github.com/marcellovictorino/desk-check/actions/workflows/desktop.yml?query=branch%3Adesktop+event%3Apush)
   and choose the newest passing run.
2. Download **desk-check-windows-installer** and unzip it to get `Desk-Check-Setup-<version>.exe`.
3. Run it. The installer is not signed yet, so Windows shows **Windows protected your PC**:
   choose **More info**, then **Run anyway**. It installs for your user only, with no
   administrator rights, and opens Desk Check.
4. If Check desk says it has no camera permission, open Windows **Settings**, **Privacy &
   security**, **Camera**, and turn on **Camera access** and **Let desktop apps access your
   camera**.

## Development

Needs Node.js 24 or later.

```sh
cd desktop
npm ci                  # locked dependencies
npm run fetch-model     # downloads the face model once and checks its SHA-256
npm start               # builds dist/ and runs the app
npm run typecheck
npm test                # unit tests, including the shared maths cases
npm run e2e             # runs the built app with Chromium's stand-in camera
npm run dist:win        # Windows installer in release/ (on Windows)
```

`src/core` holds the maths, advice and wording with no camera or window, where the tests reach
it. `src/core/geometry.ts` and `src/core/advice.ts` port `Sources/DeskCheckCore/Geometry.swift`
and `Advice.swift`. Both copies run the cases in `Tests/shared/maths-cases.json`, so change the
two together and add a case there when the maths changes.

`src/main` is the Electron main process: the tray flyout or window, the request block and the
permission rules. `src/renderer` is the panel and the camera code.

## Licences

Desk Check is MIT-licensed. MediaPipe and its face model are Apache 2.0; Electron and Chromium
carry their own open-source licences, listed in the installed app.
