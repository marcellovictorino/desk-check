# Security policy

## Report a vulnerability

Please report security problems privately, not in a public issue. Use GitHub's private
vulnerability reporting: open the [Security tab](https://github.com/marcellovictorino/desk-check/security)
of this repository and choose **Report a vulnerability**. Only the maintainer can read the report.

Include what you found, the version (the Mac app's `desk-check --version`, or the release tag of
the Windows and Linux app), and the steps to reproduce it. Desk Check is maintained by one person
in their own time, so there is no response deadline, but reports are read and acknowledged.

## What counts

Desk Check opens the webcam only while a check runs, keeps no camera images and is built to send
no data. Reports about any of these are the most useful:

- the camera staying on, or being used outside a check;
- the app making a network request, or saving an image or reading;
- a release file whose SHA-256 hash or build attestation does not match the release page;
- a flaw in the installer, the release workflow or a bundled component.

## Supported versions

Only the newest release of each app (Mac `v<version>`, Windows and Linux `desktop-v<version>`)
gets fixes. The Windows and Linux app has no updater: a fix is a new release to download.

## Verifying a download

`desktop/README.md` explains how to check a Windows or Linux download against `SHA256SUMS.txt`
and with `gh attestation verify`.
