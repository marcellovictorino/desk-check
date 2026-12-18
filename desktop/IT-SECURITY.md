# Desk Check for Windows: summary for IT review

Desk Check reads where your eyes are through the webcam and says, in centimetres, how to move
your screen. This page describes how the Windows app works, for a team deciding whether to allow
it. It is a description, not a guarantee; the source code is public and the facts below can be
checked against it.

Desk Check is free, open-source software under the MIT licence, provided "as is", without warranty of any kind. It gives ergonomic suggestions, not medical advice. It runs entirely on your computer: it sends no data and stores no camera images. Use it at your own risk.

- Source and releases: <https://github.com/marcellovictorino/desk-check>
- Security contact: private vulnerability reporting on that repository (see `SECURITY.md`)

## What to allow

The installer is **not code-signed**, so on a managed PC it may be blocked by SmartScreen or by an
application-control policy such as AppLocker. It is built for a hash rule:

| File | Rule | Per version |
| --- | --- | --- |
| `Desk-Check-Setup-<version>.exe` | File hash rule for the installer | New rule for every release |
| `Desk Check.exe` in the install folder | File hash rule for the installed program | New rule for every release |
| `Uninstall Desk Check.exe` in the install folder | File hash rule for the uninstaller | New rule for every release; the next version's installer runs the old uninstaller first |

First check the installer against its line in `SHA256SUMS.txt` and with
`gh attestation verify` (below). Then create the rules from the verified files themselves: AppLocker
and Windows Defender Application Control compute their own Authenticode hash for executables,
which is not the flat SHA-256 in `SHA256SUMS.txt`. Install once on a test PC to get the program and
the uninstaller. Each release is built in public from a tag and carries a build attestation, so IT
can confirm who built the files.

## Install

- Per-user install, under `%LOCALAPPDATA%\Programs`. No administrator rights are needed, and no
  service, driver, scheduled task or startup entry is added. The installer's all-users option is
  disabled for a standard user.
- Uninstall through **Settings**, **Apps**, **Installed apps**.
- No updater. A new version is a new download and, under a hash rule, a new rule.

## Camera

- The camera turns on only when the user starts a check, for at most 8 seconds, and asks for video
  only (no microphone).
- Each frame is analysed in memory and dropped. Only eye positions are kept, for the length of one
  check.
- Windows must allow it: **Settings**, **Privacy & security**, **Camera**, with **Camera access**
  and **Let desktop apps access your camera** on. IT can set these by policy.

## Network

- The app contains no network code of its own. It bundles its face model and eye-finder code and
  never downloads them.
- Inside the app, every request that does not come from its own files is cancelled, and the
  panel runs under a content policy that allows only its own files.
- This block is the app's own code, not the operating system, so it is weaker than an operating
  system rule. A Windows Firewall outbound block for `Desk Check.exe` is safe: the app does not use
  the network, so nothing depends on it.

## Storage

- No camera images and no readings are saved. The app has no settings file in this version.
- Like any Electron app, it may keep ordinary session files under `%APPDATA%\Desk Check`. Uninstalling
  removes the program; those files can be deleted by hand.

## Build checks

Each release is produced by a public workflow from a `desktop-v<version>` tag, which must sit on
the project's `win-linux` branch. The workflow:

1. runs the type-check, the unit tests and an end-to-end test of the built app;
2. writes `SHA256SUMS.txt` for every release file;
3. attests every file with GitHub's build provenance, so `gh attestation verify <file> -R marcellovictorino/desk-check` names the workflow that built it;
4. publishes a CycloneDX component inventory (`sbom.cdx.json`) and attests it to the installer and the Linux file;
5. scans the installer and unpacked app with Microsoft Defender on the build machine and quotes the signature version and result in the release notes, or says the scan was unavailable;
6. turns off Electron's run-as-Node, `NODE_OPTIONS` and inspector switches, and turns on embedded ASAR integrity and loading only from the ASAR archive, then reads them back from the built program.

A scan with no detections is not proof that a file is safe; it is one of several checks.

## Verify a download

```powershell
Get-FileHash .\Desk-Check-Setup-<version>.exe -Algorithm SHA256   # compare with SHA256SUMS.txt
gh attestation verify .\Desk-Check-Setup-<version>.exe -R marcellovictorino/desk-check
```
