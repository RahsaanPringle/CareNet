@echo off
cd /d "%~dp0"
node dev-server.js
if errorlevel 1 pause
