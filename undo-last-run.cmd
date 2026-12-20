@echo off
rem Puts back your settings and stats from the backup the launcher made when it started at 11:43 today.
rem What is there now is kept next to it as *.before-undo.bak, so nothing is thrown away.
set "REAL=%APPDATA%\SkyvaintGameLauncher"
set "B=%LOCALAPPDATA%\SkyvaintGameLauncher\backups"
tasklist /FI "IMAGENAME eq SkyvaintGameLauncher.exe" | find /I "SkyvaintGameLauncher" >NUL && (
  echo The launcher is still open. Quit it from the tray first, then run this again.
  pause
  exit /b 1
)
copy /Y "%REAL%\config.json" "%REAL%\config.json.before-undo.bak" >NUL
copy /Y "%REAL%\state.json" "%REAL%\state.json.before-undo.bak" >NUL
copy /Y "%B%\config-20261030-114311.json" "%REAL%\config.json" >NUL
copy /Y "%B%\state-20261030-114311.json" "%REAL%\state.json" >NUL
echo Your 11:43 save is back. Starting the launcher.
start "" "%~dp0bin\Release\net9.0-windows\SkyvaintGameLauncher.exe"
timeout /t 3 >NUL
