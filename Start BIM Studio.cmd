@echo off
title BIM Studio - keep this window open while you work
if not exist "%~dp0app\scripts\start.mjs" goto zip
where node >nul 2>nul
if errorlevel 1 goto node
node "%~dp0app\scripts\start.mjs"
pause
exit /b

:zip
echo.
echo This file is still inside the ZIP, or it was moved out of its folder.
echo Right-click the ZIP, choose "Extract All", and start it from the new folder.
echo.
pause
exit /b

:node
echo.
echo BIM Studio needs Node.js. Install it from https://nodejs.org
echo Then close this window and start again.
echo.
pause
