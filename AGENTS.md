# Desk Check

A macOS menu bar app (Swift Package, no Xcode project) that reads where your eyes are through the webcam and says, in centimetres, how to move your screen and desk. `README.md` describes what it does and its privacy promises.

## The gate

Run `scripts/check.sh` before every pull request. The pull request workflow runs this script and a separate Gitleaks history scan on Ubuntu; passing this script alone does not mean all CI checks pass. It stops at the first failing step and names it:

1. `swift format lint --strict --recursive Sources Tests` (style: `.swift-format`; fix with `swift format -i --recursive Sources Tests`)
2. `brew style Formula/desk-check.rb` (Homebrew's style rules, so the tap accepts the formula at release; needs Homebrew)
3. `swift test`, passing the active toolchain's testing plugins folder with `-Xswiftc -plugin-path`; it retries once, and says so, only when the build reports "plugin for module 'TestingMacros' not found"
4. `sh scripts/test-next-version.sh` (the release version rules)
5. `scripts/build-app.sh 0.0.0-ci <temp folder>` (real build, signed ad hoc with the sandbox entitlements)
6. `Tests/verify-app.sh <app>` (permissions the README promises)
7. `Tests/verify-wrapper.sh <app> 0.0.0-ci` (`desk-check --version` and the launcher)

`Tests/sandbox-probe.sh` is not part of the gate. It runs the sandbox against your real `~/.config/desk-check`; run it by hand after changing `Resources/DeskCheck.entitlements` or settings-file code.

## Conventions

- Commit subjects are `type(scope): summary` with `feat`, `fix`, `chore`, `test`, `refactor`, `docs` or `perf`. `scripts/next-version.sh` turns `feat`, `fix` and breaking commits into a release on each merge to main, so never label a fix as a feature.
- Keep logic in `Sources/DeskCheckCore` where tests can reach it; `Sources/DeskCheck` is the app shell.
- `.architecture.json` maps the parts, links and state machines; update it when a change moves any of them.

## The desktop app

`desktop/` is the Electron and TypeScript app for Windows and Linux; its README says how to build and run it. Its Windows gate in `.github/workflows/desktop.yml` installs dependencies, type-checks, tests the app and release helpers, fetches the model, builds the installer, checks its packaged files and fuses, and tests the fused app.

- `desktop/src/core/geometry.ts` and `advice.ts` port `Geometry.swift` and `Advice.swift`. Both copies run `Tests/shared/maths-cases.json`: change them together and add a case there.
- `desktop.yml` checks the desktop app without publishing. `desktop-release.yml` publishes Windows and Linux downloads for matching `desktop-v*` tags on the win-linux branch; Mac releases remain on main through `release.yml`.
- Release packaging hardens Electron fuses. The end-to-end journey `desktop/e2e/app.e2e.ts` runs against the development app, and `npm run e2e:fused` runs its page journeys (camera check, offline content policy, eight-second camera limit) on the fused packaged app over a debugging port; the journeys that read the main process stay on the development app.
