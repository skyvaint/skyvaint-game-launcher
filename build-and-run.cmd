@echo off
rem Closes Skyvaint (like tray -> Quit, so it saves first), builds it (Release) and starts the new one.
rem Start it from File Explorer (double-click). Everything is logged to build.log.
rem Version 3 was called SkyvaintGameLauncher.exe and version 4 is Skyvaint.exe: either one is closed. Both answer
rem the same --quit, so whichever file is there can ask whichever copy runs.
cd /d "%~dp0"
echo [%date% %time%] build-and-run started > build.log
set "OUT=%~dp0bin\Release\net9.0-windows"
set "EXE=%OUT%\Skyvaint.exe"
set "OLD=%OUT%\SkyvaintGameLauncher.exe"
call :running
if not errorlevel 1 (
  echo Closing the running copy...
  echo Closing the running copy >> build.log
  if exist "%EXE%" ( "%EXE%" --quit ) else if exist "%OLD%" ( "%OLD%" --quit )
  for /L %%i in (1,1,30) do (
    call :running || goto closed
    timeout /t 1 /nobreak >NUL
  )
  echo skyvaint didn't close. Quit it from the tray, then run this again.
  echo Did not close >> build.log
  pause
  exit /b 1
)
:closed
echo Building... (this takes a minute)
dotnet build -c Release >> build.log 2>&1
if errorlevel 1 (
  echo BUILD FAILED >> build.log
  echo.
  echo BUILD FAILED - tell Claude, the details are in build.log
  findstr /I /C:" error " build.log
  pause
  exit /b 1
)
echo BUILD OK >> build.log
echo Build OK, starting skyvaint.
start "" "%EXE%"
timeout /t 3 >NUL
exit /b 0

rem errorlevel 0 when Skyvaint (either name) is running
:running
tasklist /FI "IMAGENAME eq Skyvaint.exe" 2>NUL | find /I "Skyvaint.exe" >NUL && exit /b 0
tasklist /FI "IMAGENAME eq SkyvaintGameLauncher.exe" 2>NUL | find /I "SkyvaintGameLauncher.exe" >NUL && exit /b 0
exit /b 1
