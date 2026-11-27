@echo off
cd /d "%~dp0"
title CRM
where node >nul 2>nul
if errorlevel 1 goto nonode

node scripts/prepare.mjs deps
if errorlevel 1 goto fail

call npm run setup
if errorlevel 1 goto fail

call npm run create-admin

node scripts/prepare.mjs build
if errorlevel 1 goto fail

echo.
echo Close this window to stop.
set OPEN_BROWSER=1
call npm start
pause
exit /b 0

:nonode
echo Node.js is not installed. Install the LTS version from https://nodejs.org and run again.
pause
exit /b 1

:fail
echo.
echo A step failed. Please copy the error text above and send it to the developer.
pause
exit /b 1
