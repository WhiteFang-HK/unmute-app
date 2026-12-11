@echo off
title UNMUTE on Android
cd /d "%~dp0"
set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
set "PATH=%PATH%;%ANDROID_HOME%\platform-tools"
echo Opening UNMUTE on the Android emulator (installs Expo Go the first time)...
call npx expo start --android --port 8082
pause
