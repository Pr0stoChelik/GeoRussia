@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || goto :missing
where npm.cmd >nul 2>&1 || goto :missing
if not exist node_modules\vite\bin\vite.js (
  call npm.cmd ci
  if errorlevel 1 goto :failed
)
if not exist dist\sw.js (
  call npm.cmd run build
  if errorlevel 1 goto :failed
)
if not defined GEORUSSIA_NO_BROWSER start "" /min powershell.exe -NoProfile -Command "for ($i=0; $i -lt 60; $i++) { try { if ((Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:5173/' -TimeoutSec 1).StatusCode -eq 200) { Start-Process 'http://127.0.0.1:5173/'; break } } catch {}; Start-Sleep -Milliseconds 500 }"
node node_modules\vite\bin\vite.js preview --host 127.0.0.1 --port 5173 --strictPort
if errorlevel 1 goto :failed
exit /b 0
:missing
echo Node.js 22+ and npm are required. Get Node.js from https://nodejs.org/
goto :failed
:failed
echo GeoRussia could not start. Check the error above.
if not defined GEORUSSIA_NO_BROWSER pause
exit /b 1
