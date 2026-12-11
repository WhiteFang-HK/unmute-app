@echo off
title UNMUTE test builds
cd /d "%~dp0"
set EAS_NO_VCS=1
set EAS_BUILD_NO_EXPO_GO_WARNING=true
set LOG=device-builds\build-log.txt
if not exist device-builds mkdir device-builds
echo Started %date% %time% > %LOG%
echo.
echo  ==== UNMUTE: building test apps in Expo's cloud ====
echo  This takes 15-40 minutes. Keep this window open.
echo.
echo Step 1 of 4: checking your Expo sign-in...
call npx --yes eas-cli@latest whoami
if errorlevel 1 (
  echo Not signed in. Type your Expo username and password below.
  call npx --yes eas-cli@latest login
)
echo Step 1 done >> %LOG%
echo.
echo Step 2 of 4: linking this folder to your Expo account (one time)...
call npx --yes eas-cli@latest init --non-interactive --force
if errorlevel 1 (echo Step 2 FAILED >> %LOG%) else (echo Step 2 done >> %LOG%)
echo.
echo Step 3 of 4: iPhone simulator build (no Apple account needed)...
call npx --yes eas-cli@latest build -p ios --profile device-test --non-interactive --wait
if errorlevel 1 (echo Step 3 FAILED >> %LOG%) else (echo Step 3 done >> %LOG%)
echo.
echo Step 4 of 4: downloading the finished apps into the device-builds folder...
call node scripts\fetch-builds.mjs
echo Finished %date% %time% >> %LOG%
echo.
echo All done. You can close this window.
pause
