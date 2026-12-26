# Desk Check

A macOS menu bar app (Swift Package, no Xcode project) that reads where your eyes are through the webcam and says, in centimetres, how to move your screen and desk. `README.md` describes what it does and its privacy promises.

## The gate

Run `scripts/check.sh` before every pull request. The pull request workflow runs this script and a separate Gitleaks history scan on Ubuntu; passing this script alone does not mean all CI checks pass. It stops at the first failing step and names it:

1. `swift format lint --strict --recursive Sources Tests` (style: `.swift-format`; fix with `swift format -i --recursive Sources Tests`)
2. `brew style Formula/desk-check.rb` (Homebrew's style rules, so the tap accepts the formula at release; needs Homebrew)
3. `sh scripts/check-test-stubs.sh` and its own test `sh scripts/test-check-test-stubs.sh`: test shell scripts may not flatten stand-in arguments (see the table below)
4. `swift test`, passing the active toolchain's testing plugins folder with `-Xswiftc -plugin-path`; it retries once, and says so, only when the build reports "plugin for module 'TestingMacros' not found"
5. `sh scripts/test-next-version.sh` (the release version rules)
6. `scripts/build-app.sh 0.0.0-ci <temp folder>` (real build, signed ad hoc with the sandbox entitlements)
7. `Tests/verify-app.sh <app>` (permissions the README promises)
8. `Tests/verify-wrapper.sh <app> 0.0.0-ci` (`desk-check --version` and the launcher)

`Tests/sandbox-probe.sh` is not part of the gate. It runs the sandbox against your real `~/.config/desk-check`; run it by hand after changing `Resources/DeskCheck.entitlements` or settings-file code.

## Conventions

- Commit subjects are `type(scope): summary` with `feat`, `fix`, `chore`, `test`, `refactor`, `docs` or `perf`. `scripts/next-version.sh` turns `feat`, `fix` and breaking commits into a release on each merge to main, so never label a fix as a feature.
- Keep logic in `Sources/DeskCheckCore` where tests can reach it; `Sources/DeskCheck` is the app shell.
- `.architecture.json` maps the parts, links and state machines; update it when a change moves any of them.

## Rules and their enforcers

Each rule has one enforcer. If a class of mistake recurs despite its enforcer, the enforcer is wrong: fix it rather than add a second rule.

| Rule | Enforcer |
| --- | --- |
| Test stand-ins record each argument separately (`printf '%s\n' "$@"` plus an end marker; match `"$1"`, `"$2"`, `"$#"`, never `"$*"`) | `scripts/check-test-stubs.sh` (gate step 3); a line may opt out with `# stub-args: ok <why>` |
| Tests do not pin copied literals such as CSS constants and copy | written rule (reviewers and authors) |
| `docs/index.html` copy matches the app | roborev |
