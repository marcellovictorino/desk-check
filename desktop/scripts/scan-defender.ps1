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
  '- Microsoft Defender scan unavailable: MpCmdRun.exe was not found on the runner.' | Set-Content -Encoding utf8 defender-notes.txt
  exit 0
}
& $scanner -SignatureUpdate
$update = $LASTEXITCODE
if ($update -ne 0) {
  # A hosted runner may be installing its own update (0x80070652); one retry after a pause.
  Start-Sleep -Seconds 60
  & $scanner -SignatureUpdate
  $update = $LASTEXITCODE
}
if ($update -eq 0) { $notes += '- Signature update: succeeded.' }
else { $notes += "- Signature update: unavailable or failed (exit $update)." }
$status = $null
try {
  $status = Get-MpComputerStatus -ErrorAction Stop
  $version = $status.AntivirusSignatureVersion
  if (-not $version) { $version = 'unavailable' }
} catch { $version = 'unavailable' }
$notes += "- Signature version: $version."
$installer = @(Get-ChildItem release/Desk-Check-Setup-*.exe)
if ($installer.Count -ne 1) { throw 'Expected exactly one Windows installer.' }
# Hosted runners may make Defender skip the NSIS installer. A throwaway CI runner lifts the archive
# and exclusion settings that cause it before scanning; on anyone else's computer they are only logged.
$ci = $env:GITHUB_ACTIONS -eq 'true'
try {
  $prefs = Get-MpPreference -ErrorAction Stop
  Write-Host "Defender settings before the scan: DisableArchiveScanning=$($prefs.DisableArchiveScanning); ExclusionPath=$($prefs.ExclusionPath -join ';'); ExclusionExtension=$($prefs.ExclusionExtension -join ';')"
  if ($ci) { Set-MpPreference -DisableArchiveScanning $false -ErrorAction Stop }
  $release = (Resolve-Path 'release').Path
  foreach ($excluded in @($prefs.ExclusionPath)) {
    if ($ci -and $excluded -and $release.StartsWith($excluded.TrimEnd('\'), [StringComparison]::OrdinalIgnoreCase)) {
      Remove-MpPreference -ExclusionPath $excluded -ErrorAction Stop
      Write-Host "Removed Defender exclusion $excluded"
    }
  }
  if ($ci -and (@($prefs.ExclusionExtension) -contains 'exe' -or @($prefs.ExclusionExtension) -contains '.exe')) {
    Remove-MpPreference -ExclusionExtension $prefs.ExclusionExtension -ErrorAction Stop
    Write-Host 'Removed Defender extension exclusions'
  }
} catch { Write-Host "Could not read or change Defender settings: $($_.Exception.Message)" }
# Defender may skip an installer on the runner's data drive, so the installer is also scanned as a copy
# on the system drive, and as the files inside it, which is what the installer puts on a computer.
$work = Join-Path $env:SystemDrive 'desk-check-scan'
New-Item -ItemType Directory -Force -Path $work | Out-Null
$copy = Join-Path $work $installer[0].Name
Copy-Item $installer[0].FullName $copy
$extracted = Join-Path $work 'installer-contents'
$sevenZip = (Get-Command 7z.exe -ErrorAction SilentlyContinue).Source
if (-not $sevenZip) { $sevenZip = Join-Path $env:ProgramFiles '7-Zip\7z.exe' }
if (-not (Test-Path $sevenZip)) { throw '7-Zip is needed to extract the installer for scanning and was not found.' }
& $sevenZip x $copy "-o$extracted" -y | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not extract the installer for scanning.' }
$targets = @(
  @{ Path = $installer[0].FullName; Label = $installer[0].Name },
  @{ Path = $copy; Label = "copy of $($installer[0].Name) on $($env:SystemDrive)" },
  @{ Path = $extracted; Label = "files extracted from $($installer[0].Name)" },
  @{ Path = (Resolve-Path 'release/win-unpacked').Path; Label = 'win-unpacked' }
)
foreach ($item in $targets) {
  $target = $item.Path
  $name = $item.Label
  $started = Get-Date
  $output = (& $scanner -Scan -ScanType 3 -File $target 2>&1 | Out-String)
  $result = $LASTEXITCODE
  Write-Host $output
  # MpCmdRun exits 0 after it removes a detection too, so exit status alone never proves a clean scan.
  $detections = @()
  try {
    $detections = @(Get-MpThreatDetection -ErrorAction Stop | Where-Object {
        $_.InitialDetectionTime -ge $started -and ($_.Resources | Where-Object { $_ -like "*$target*" })
      })
  } catch { }
  if ($detections.Count -gt 0 -or $output -match 'found [1-9]\d* threat') {
    throw "Microsoft Defender detected a threat in ${name}; the release is stopped."
  }
  if ($result -eq 2 -and $status -and $status.AntivirusEnabled -eq $false) {
    $notes += "- Scan of ${name}: unavailable; Defender antivirus is disabled (exit 2)."
  } elseif ($result -eq 2) {
    throw "Microsoft Defender returned exit 2 for ${target}: malware or a scanning error requires investigation."
  } elseif ($result -eq 0 -and $output -match 'found no threats') {
    $notes += "- Scan of ${name}: no threats found."
  } elseif ($result -eq 0 -and $output -match 'was skipped') {
    $notes += "- Scan of ${name}: skipped by Microsoft Defender (exit 0); not reported as clean."
  } elseif ($result -eq 0) {
    $notes += "- Scan of ${name}: finished without a clean confirmation (exit 0); not reported as clean."
  } else {
    $notes += "- Scan of ${name}: unavailable or failed (exit $result)."
  }
}
$notes | Set-Content -Encoding utf8 defender-notes.txt
Get-Content defender-notes.txt
$global:LASTEXITCODE = 0
