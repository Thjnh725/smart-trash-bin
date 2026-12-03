@echo off
chcp 65001 >nul
title Smart Trash Bin - MQTT broker cuc bo (du phong)
cd /d "%~dp0"
echo Broker cuc bo cho demo khi khong dung HiveMQ Cloud.
echo   Node-RED : 127.0.0.1 cong 1883 (khong TLS)
echo   Mo phong 3D : ws://127.0.0.1:8083/mqtt
echo   Mo phong 3D (trang web): http://127.0.0.1:8083/
echo Dong cua so nay = tat broker.
node mini_broker.js
pause
