@echo off
title BIM Studio - keep this window open while you work
cd /d "%~dp0app"
if not exist dist\index.html call npm run build
set "C=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if exist "%C%" (start "" "%C%" --app=http://localhost:5180) else (start "" http://localhost:5180)
call npx vite preview --port 5180 --strictPort
echo.
echo BIM Studio is already running, or it could not start. You can close this window.
pause
