@echo off
setlocal
cd /d "%~dp0"
node scripts\start-server.cjs
if errorlevel 1 pause
