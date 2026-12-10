@echo off
title UNMUTE Android test helper
cd /d "%~dp0"
node scripts\android-bridge.mjs
pause
