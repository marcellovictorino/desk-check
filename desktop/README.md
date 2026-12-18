# Desk Check for Windows and Linux

Desk Check for Windows and Linux, built with Electron and TypeScript. The Mac app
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

## Install

Download Desk Check from the [releases page](https://github.com/marcellovictorino/desk-check/releases).
Releases of the Windows and Linux app are tagged `desktop-v<version>`; the Mac app has its own
releases, tagged `v<version>`, and this app does not replace it. Every release has the same files:
`Desk-Check-Setup-<version>.exe` for Windows, an `.AppImage` for Linux, `SHA256SUMS.txt`
and `sbom.cdx.json`, a list of what the app bundles. **Verify your download** (below) before you
run it. There is no automatic updater: a new version is a new download from the same page.

### Windows

1. Download `Desk-Check-Setup-<version>.exe` and `SHA256SUMS.txt` into the same folder, and
   [verify the download](#verify-your-download).
2. Run the installer. Windows may show **Windows protected your PC**; see
   [the SmartScreen warning](#the-smartscreen-warning-windows-protected-your-pc).
3. Read the licence page, choose **I Agree**, then **Install**. The installer needs no
   administrator rights: it installs for your user only, under `%LOCALAPPDATA%\Programs`, and
   its all-users option stays disabled unless you run it as an administrator.
4. Desk Check starts in the notification area by the clock. If the camera does not work, see
   [the camera setting](#the-camera-setting-on-windows).

To remove it, use **Settings**, **Apps**, **Installed apps**, then **Desk Check**, **Uninstall**.
If your computer belongs to your employer and blocks the installer, send your IT team
[IT-SECURITY.md](IT-SECURITY.md) and the release page: they can allow this version by its hash.

### Linux

1. Download the `.AppImage` and `SHA256SUMS.txt` into the same folder, and
   [verify the download](#verify-your-download).
2. Make it executable and run it:

   ```sh
   chmod +x Desk-Check-*.AppImage    # or the file's exact name
   ./Desk-Check-*.AppImage
   ```

3. Linux shows no warning step. An AppImage needs FUSE 2 to start; if it will not,
   run it with `--appimage-extract-and-run`.
4. To remove it, delete the file. Electron may also leave browser-style session files, never camera images, in `~/.config/Desk Check`; delete that folder too if you want it gone.

## Verify your download

Each release carries a checksum list and a signed statement of where its files came from. The
installer is not code-signed, so checking them is how you know the file is the one built from
this repository.

**1. Check the SHA-256 hash.** Put `SHA256SUMS.txt` beside the download.

On Windows, in PowerShell, in the folder with the files:

```powershell
Get-FileHash .\Desk-Check-Setup-<version>.exe -Algorithm SHA256
```

Compare the `Hash` value with the line for that file in `SHA256SUMS.txt` (case does not matter).
They must be identical.

On Linux, in the folder with the files:

```sh
sha256sum -c --ignore-missing SHA256SUMS.txt
```

It prints `OK` after each file it finds. A line that says `FAILED` means do not run the file.

**2. Check the build attestation (optional, needs the GitHub CLI).** The attestation is GitHub's
signed record that the file came from this repository's release workflow:

```sh
gh attestation verify <file> -R marcellovictorino/desk-check
```

A match prints `Verification succeeded!` and names the workflow that built the file. The hash
check proves the file you hold is the one listed; the attestation proves who built the list.

## The SmartScreen warning ("Windows protected your PC")

Windows may stop the installer with a blue **Windows protected your PC** window. This happens
because the installer is not signed with a code-signing certificate, which costs money every year,
and Windows has not yet seen enough downloads of this file to trust it. The window means "unknown
publisher", not "malware found".

If you have verified the hash above, choose **More info**, then **Run anyway**. If the hash did
not match, close the window and do not install. On a computer managed by your employer, the
choice may be missing; then your IT team decides (see [IT-SECURITY.md](IT-SECURITY.md)).

## The camera setting on Windows

Desktop apps can use the camera only if Windows allows it. Open **Settings**, **Privacy &
security**, **Camera**, and turn on **Camera access** and **Let desktop apps access your
camera**. On a managed computer your IT team may control these switches. Desk Check turns the
camera on only during a check, for at most 8 seconds, and Windows shows its camera indicator
while it is on.

## Disclaimer

Desk Check is free, open-source software under the MIT licence, provided "as is", without warranty of any kind. It gives ergonomic suggestions, not medical advice. It runs entirely on your computer: it sends no data and stores no camera images. Use it at your own risk.

To report a security problem, see [SECURITY.md](../SECURITY.md).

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
