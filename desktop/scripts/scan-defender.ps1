$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$notes = @()
$platforms = Join-Path $env:ProgramData 'Microsoft\Windows Defender\Platform'
$scanner = Get-ChildItem $platforms -Directory -ErrorAction SilentlyContinue |
  Sort-Object Name -Descending | ForEach-Object { Join-Path $_.FullName 'MpCmdRun.exe' } |
  Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $scanner) {
  $fallback = Join-Path $env:ProgramFiles 'Windows Defender\MpCmdRun.exe'
  if (Test-Path $fallback) { $scanner = $fallback }
}
if (-not $scanner) {
  'Microsoft Defender scan unavailable: MpCmdRun.exe was not found on the runner.' | Set-Content -Encoding utf8 defender-notes.txt
  exit 0
}
& $scanner -SignatureUpdate
$update = $LASTEXITCODE
if ($update -eq 0) { $notes += 'Signature update: succeeded.' }
else { $notes += "Signature update: unavailable or failed (exit $update)." }
$status = $null
try {
  $status = Get-MpComputerStatus -ErrorAction Stop
  $version = $status.AntivirusSignatureVersion
  if (-not $version) { $version = 'unavailable' }
} catch { $version = 'unavailable' }
$notes += "Signature version: $version."
$installer = @(Get-ChildItem release/Desk-Check-Setup-*.exe)
if ($installer.Count -ne 1) { throw 'Expected exactly one Windows installer.' }
foreach ($target in @($installer[0].FullName, (Resolve-Path 'release/win-unpacked').Path)) {
  & $scanner -Scan -ScanType 3 -File $target
  $result = $LASTEXITCODE
  if ($result -eq 2 -and $status -and $status.AntivirusEnabled -eq $false) {
    $notes += "Scan of $(Split-Path $target -Leaf): unavailable; Defender antivirus is disabled (exit 2)."
  } elseif ($result -eq 2) {
    throw "Microsoft Defender returned exit 2 for ${target}: malware or a scanning error requires investigation."
  } elseif ($result -eq 0) {
    $notes += "Scan of $(Split-Path $target -Leaf): completed (exit 0; malware may have been remediated)."
  } else {
    $notes += "Scan of $(Split-Path $target -Leaf): unavailable or failed (exit $result)."
  }
}
$notes | Set-Content -Encoding utf8 defender-notes.txt
Get-Content defender-notes.txt
$global:LASTEXITCODE = 0
