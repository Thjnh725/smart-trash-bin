@echo off
chcp 65001 >nul
title Cai dat Node-RED cho Smart Trash Bin
cd /d "%~dp0"
echo ============================================
echo  Cai dat Node-RED + node-red-dashboard
echo ============================================
where node >nul 2>nul
if errorlevel 1 (
  echo [1/4] Chua co Node.js. Dang cai bang winget...
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
  echo.
  echo Da cai Node.js. HAY DONG cua so nay va chay lai file .bat mot lan nua.
  pause
  exit /b
) else (
  echo [1/4] Da co Node.js:
  node -v
)
echo [2/4] Cai Node-RED (co the mat vai phut)...
call npm install -g --unsafe-perm node-red
echo [3/4] Cai node-red-dashboard...
if not exist "%USERPROFILE%\.node-red" mkdir "%USERPROFILE%\.node-red"
pushd "%USERPROFILE%\.node-red"
call npm install node-red-dashboard
popd
echo [4/4] Chep flow vao Node-RED...
if exist "%USERPROFILE%\.node-red\flows.json" copy /Y "%USERPROFILE%\.node-red\flows.json" "%USERPROFILE%\.node-red\flows.backup.json" >nul
copy /Y "%~dp0flows_smartbin.json" "%USERPROFILE%\.node-red\flows.json"
echo.
echo Xong. Dang mo Node-RED...
echo Sau khi thay dong "Server now running", mo:
echo   Trinh soan thao: http://127.0.0.1:1880
echo   Dashboard:       http://127.0.0.1:1880/ui
echo Con phai nhap tai khoan HiveMQ vao node MQTT roi bam Deploy.
echo Mo phong 3D:      http://127.0.0.1:1880/sim3d
echo Khong co HiveMQ: chay 10_Cong_Cu\chay_broker_cuc_bo.bat va import flows_smartbin_local.json
start "" http://127.0.0.1:1880
call node-red
pause
