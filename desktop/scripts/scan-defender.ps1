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
# A hosted runner may be installing its own update (0x80070652), so retry after a pause.
for ($try = 1; $try -le 3; $try++) {
  & $scanner -SignatureUpdate
  $update = $LASTEXITCODE
  if ($update -eq 0) { break }
  if ($try -lt 3) { Start-Sleep -Seconds 60 }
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
$work = Join-Path $env:SystemDrive 'desk-check-scan'
try {
  $prefs = Get-MpPreference -ErrorAction Stop
  Write-Host "Defender settings before the scan: DisableArchiveScanning=$($prefs.DisableArchiveScanning); ExclusionPath=$($prefs.ExclusionPath -join ';'); ExclusionExtension=$($prefs.ExclusionExtension -join ';')"
  if ($ci) { Set-MpPreference -DisableArchiveScanning $false -ErrorAction Stop }
  $release = (Resolve-Path 'release').Path
  foreach ($excluded in @($prefs.ExclusionPath)) {
    $covers = $excluded -and ($release, $work | Where-Object { $_.StartsWith($excluded.TrimEnd('\'), [StringComparison]::OrdinalIgnoreCase) })
    if ($ci -and $covers) {
      Remove-MpPreference -ExclusionPath $excluded -ErrorAction Stop
      Write-Host "Removed Defender exclusion $excluded"
    }
  }
  if ($ci -and (@($prefs.ExclusionExtension) -contains 'exe' -or @($prefs.ExclusionExtension) -contains '.exe')) {
    Remove-MpPreference -ExclusionExtension $prefs.ExclusionExtension -ErrorAction Stop
    Write-Host 'Removed Defender extension exclusions'
  }
} catch { Write-Host "Could not read or change Defender settings: $($_.Exception.Message)" }
# The scan counts as clean only where Defender is shown to read the folder: the runner image excludes
# whole drives, and a path Defender was told to skip also prints "found no threats". On the CI runner the
# folder must hold no exclusion and must detect a runtime-built EICAR test file (never stored in the repository).
try {
  $engine = Get-MpComputerStatus -ErrorAction Stop
  Write-Host "Defender engine after the settings change: AMRunningMode=$($engine.AMRunningMode); AntivirusEnabled=$($engine.AntivirusEnabled); AMServiceEnabled=$($engine.AMServiceEnabled); RealTimeProtectionEnabled=$($engine.RealTimeProtectionEnabled)"
} catch { Write-Host "Could not read the Defender engine status: $($_.Exception.Message)" }
$copyFolder = Join-Path $work 'installer'
New-Item -ItemType Directory -Force -Path $copyFolder | Out-Null
$copy = Join-Path $copyFolder $installer[0].Name
Copy-Item $installer[0].FullName $copy
$publishedHash = (Get-FileHash $installer[0].FullName -Algorithm SHA256).Hash.ToLowerInvariant()
if ((Get-FileHash $copy -Algorithm SHA256).Hash.ToLowerInvariant() -ne $publishedHash) { throw 'The installer copy differs from the installer.' }
$canaryName = 'desk-check-canary.exe'
function Test-DefenderReads([string]$folder) {
  if (-not $ci) { return $false }
  try {
    $now = Get-MpPreference -ErrorAction Stop
    foreach ($excluded in @($now.ExclusionPath)) {
      if ($excluded -and ((Resolve-Path $folder).Path).StartsWith($excluded.TrimEnd('\'), [StringComparison]::OrdinalIgnoreCase)) { return $false }
    }
    if ($now.DisableArchiveScanning) { return $false }
  } catch { return $false }
  $canary = Join-Path $folder $canaryName
  # A settings change may take a while to reach the engine, so retry the test file after a pause.
  for ($try = 1; $try -le 3; $try++) {
    $since = Get-Date
    try {
      [IO.File]::WriteAllText($canary, ('X5O!P%@AP[4\PZX54(P^)7CC)7}$' + 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'))
      $out = (& $scanner -Scan -ScanType 3 -File $canary 2>&1 | Out-String)
      Write-Host "Test file scan in $folder, try ${try}: exit $LASTEXITCODE; $($out.Trim())"
      $seen = @(Get-MpThreatDetection -ErrorAction SilentlyContinue | Where-Object {
          $_.InitialDetectionTime -ge $since -and ($_.Resources | Where-Object { $_ -like "*$canaryName*" })
        })
      if ($seen.Count -gt 0 -or $out -match 'found [1-9]\d* threat') { return $true }
    } catch { Write-Host "Test file scan failed: $($_.Exception.Message)" } finally { Remove-Item $canary -Force -ErrorAction SilentlyContinue }
    if ($try -lt 3) { Start-Sleep -Seconds 30 }
  }
  return $false
}
$targets = @(
  @{ Path = $copyFolder; Scan = $copy; Label = "$($installer[0].Name) (a copy on $($env:SystemDrive) with SHA-256 $publishedHash)" },
  @{ Path = (Resolve-Path 'release/win-unpacked').Path; Scan = (Resolve-Path 'release/win-unpacked').Path; Label = 'win-unpacked' }
)
foreach ($item in $targets) {
  $target = $item.Scan
  $name = $item.Label
  $reads = Test-DefenderReads $item.Path
  $started = Get-Date
  $output = (& $scanner -Scan -ScanType 3 -File $target 2>&1 | Out-String)
  $result = $LASTEXITCODE
  Write-Host $output
  # MpCmdRun exits 0 after it removes a detection too, so exit status alone never proves a clean scan.
  $detections = @()
  try {
    $detections = @(Get-MpThreatDetection -ErrorAction Stop | Where-Object {
        $_.InitialDetectionTime -ge $started -and -not ($_.Resources | Where-Object { $_ -like "*$canaryName*" })
      } | Where-Object { $_.Resources | Where-Object { $_ -like "*$target*" } })
  } catch { }
  if ($detections.Count -gt 0 -or $output -match 'found [1-9]\d* threat') {
    throw "Microsoft Defender detected a threat in ${name}; the release is stopped."
  }
  if ($result -eq 2 -and $status -and $status.AntivirusEnabled -eq $false) {
    $notes += "- Scan of ${name}: unavailable; Defender antivirus is disabled (exit 2)."
  } elseif ($result -eq 2) {
    throw "Microsoft Defender returned exit 2 for ${target}: malware or a scanning error requires investigation."
  } elseif ($result -eq 0 -and $output -match 'found no threats' -and $reads) {
    $notes += "- Scan of ${name}: no threats found; Defender detected a test file in the same folder, so the folder was read."
  } elseif ($result -eq 0 -and $output -match 'found no threats') {
    $notes += "- Scan of ${name}: not confirmed; Defender reported no threats but did not detect a test file in the same folder."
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
