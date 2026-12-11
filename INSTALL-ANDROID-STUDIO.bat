@echo off
title Install Android Studio
cd /d "%~dp0"
if not exist device-builds mkdir device-builds
set OUT=device-builds\pc-check.txt
echo PC check %date% %time% > %OUT%
powershell -NoProfile -Command "$cs=Get-CimInstance Win32_ComputerSystem; $p=Get-CimInstance Win32_Processor; $d=Get-PSDrive C; 'RAM_GB=' + [math]::Round($cs.TotalPhysicalMemory/1GB,1); 'CPU=' + $p.Name; 'Cores=' + $p.NumberOfCores; 'VirtualizationFirmware=' + $p.VirtualizationFirmwareEnabled; 'HypervisorPresent=' + $cs.HypervisorPresent; 'C_Free_GB=' + [math]::Round($d.Free/1GB,1)" >> %OUT% 2>&1
echo.
echo  ==== Installing Android Studio (about 1.2 GB) ====
echo  If Windows asks "Do you want to allow this app to make changes?", click Yes.
echo.
winget install -e --id Google.AndroidStudio --accept-source-agreements --accept-package-agreements
echo winget_exit=%errorlevel% >> %OUT%
echo.
echo Done. You can close this window.
pause
