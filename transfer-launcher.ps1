<#
  Moves the Skyvaint Game Launcher (app + all its data) from one PC to another.

  OLD PC:  powershell -ExecutionPolicy Bypass -File transfer-launcher.ps1 -Mode Export
           -> makes Desktop\SkyvaintTransfer.zip (copy it to the new PC: USB, OneDrive, ...)
  NEW PC:  powershell -ExecutionPolicy Bypass -File transfer-launcher.ps1 -Mode Import -Zip "<path>\SkyvaintTransfer.zip"

  Run it from your own PowerShell window or File Explorer, NOT from a Claude shell (Claude's shell sees a virtual
  copy of AppData, so it would copy the wrong files).
  Import never deletes anything: whatever is already on the new PC is copied to *.before-import-<time> first.
#>
param(
  [Parameter(Mandatory)][ValidateSet('Export','Import')][string]$Mode,
  [string]$Zip = (Join-Path ([Environment]::GetFolderPath('Desktop')) 'SkyvaintTransfer.zip')
)
$ErrorActionPreference = 'Stop'

# name in the zip  ->  real folder on the PC
$Data = [ordered]@{
  'roaming'      = Join-Path $env:APPDATA      'SkyvaintGameLauncher'    # config.json, state.json, media\
  'local'        = Join-Path $env:LOCALAPPDATA 'SkyvaintGameLauncher'    # WebView data (cookies), backups\
  'roblox'       = Join-Path $env:LOCALAPPDATA 'SkyvaintRobloxManager'   # Roblox account sign-ins
  'next'         = Join-Path $env:APPDATA      'SkyvaintLauncherNext'    # v3 (Tauri) data, if used
}
$AppInstall = Join-Path $env:LOCALAPPDATA 'Programs\SkyvaintGameLauncher'
$Exe = 'SkyvaintGameLauncher.exe'

function Stop-Launcher {
  $procs = Get-Process -Name SkyvaintGameLauncher, skyvaint-launcher -ErrorAction SilentlyContinue
  if (-not $procs) { return }
  Write-Host 'Closing the launcher so it saves first...'
  foreach ($p in $procs) { try { if ($p.Path) { & $p.Path --quit } } catch {} }
  for ($i = 0; $i -lt 30 -and (Get-Process -Name SkyvaintGameLauncher, skyvaint-launcher -ErrorAction SilentlyContinue); $i++) { Start-Sleep 1 }
  if (Get-Process -Name SkyvaintGameLauncher, skyvaint-launcher -ErrorAction SilentlyContinue) {
    throw 'The launcher is still open. Quit it from the tray, then run this again.'
  }
  # WebView2 helpers can hold cookie files for a moment after the launcher closes.
  Start-Sleep 2
}

function Copy-Tree($from, $to) {
  # /E = everything incl. subfolders, no /MIR so nothing at the destination is ever deleted.
  robocopy $from $to /E /COPY:DAT /R:2 /W:1 /XJ /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Copy failed: $from -> $to (robocopy code $LASTEXITCODE)" }
}

$stage = Join-Path $env:TEMP ("sv-transfer-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))

if ($Mode -eq 'Export') {
  Stop-Launcher
  New-Item -ItemType Directory -Force $stage | Out-Null

  foreach ($k in $Data.Keys) {
    if (Test-Path $Data[$k]) { Write-Host "Packing $k  ($($Data[$k]))"; Copy-Tree $Data[$k] (Join-Path $stage $k) }
    else { Write-Host "Skipping $k (not on this PC)" }
  }

  # The app itself: the self-contained published build (no .NET install needed on the new PC).
  $appSrc = @((Join-Path $PSScriptRoot 'publish'), $AppInstall, (Join-Path $PSScriptRoot 'bin\Release\net9.0-windows')) |
            Where-Object { Test-Path (Join-Path $_ $Exe) } | Select-Object -First 1
  if ($appSrc) { Write-Host "Packing app  ($appSrc)"; Copy-Tree $appSrc (Join-Path $stage 'app') }
  else { Write-Warning 'No built launcher found; only the data is packed.' }

  if (Test-Path $Zip) { Remove-Item $Zip -Force }
  Write-Host "Zipping to $Zip ..."
  tar.exe -a -c -f $Zip -C $stage .        # tar handles files over 2 GB, unlike Compress-Archive
  if ($LASTEXITCODE -ne 0) { throw 'Zipping failed.' }
  Remove-Item $stage -Recurse -Force
  Write-Host "`nDone: $Zip  ($([math]::Round((Get-Item $Zip).Length/1MB)) MB). Copy it to the new PC and run -Mode Import." -ForegroundColor Green
}
else {
  if (-not (Test-Path $Zip)) { throw "Zip not found: $Zip" }
  Stop-Launcher
  New-Item -ItemType Directory -Force $stage | Out-Null
  Write-Host 'Unpacking...'
  tar.exe -x -f $Zip -C $stage
  if ($LASTEXITCODE -ne 0) { throw 'Unzipping failed.' }

  $time = Get-Date -Format 'yyyyMMdd-HHmmss'
  $targets = [ordered]@{} + $Data
  $targets['app'] = $AppInstall
  foreach ($k in $targets.Keys) {
    $src = Join-Path $stage $k; $dst = $targets[$k]
    if (-not (Test-Path $src)) { continue }
    if (Test-Path $dst) {
      $bak = "$dst.before-import-$time"
      Write-Host "Keeping what was here: $bak"
      Copy-Tree $dst $bak
    }
    Write-Host "Restoring $k -> $dst"
    Copy-Tree $src $dst
  }
  Remove-Item $stage -Recurse -Force

  $exePath = Join-Path $AppInstall $Exe
  if (Test-Path $exePath) {
    $ws = New-Object -ComObject WScript.Shell
    foreach ($dir in [Environment]::GetFolderPath('Desktop'), (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs')) {
      $lnk = $ws.CreateShortcut((Join-Path $dir 'Skyvaint Game Launcher.lnk'))
      $lnk.TargetPath = $exePath; $lnk.WorkingDirectory = $AppInstall; $lnk.Save()
    }
    Write-Host "`nDone. Shortcut added to the Desktop and Start menu. Starting the launcher..." -ForegroundColor Green
    Start-Process $exePath
  } else { Write-Host "`nData restored (no app was in the zip)." -ForegroundColor Green }
}
